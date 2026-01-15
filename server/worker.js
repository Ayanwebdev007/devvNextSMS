import "./env.js";
import os from "os";
import bullmq from "bullmq";
const { Worker } = bullmq;

import { Business } from "./models/business.model.js";
import { Message } from "./models/message.model.js";
import { Campaign } from "./models/campaign.model.js";
import { initializeWorkerManager, wakeWorker } from "./utils/workerManager.js";
import { evolutionService } from "./services/evolution.service.js";

import fs from "fs";
import path from "path";
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const INSTANCE_ID = `${os.hostname()}-${process.pid}`;

console.log(`[WORKER] Worker module loaded. Instance: ${INSTANCE_ID}`);

let worker = null;

const connection = process.env.REDIS_URL
    ? { url: process.env.REDIS_URL }
    : {
        host: process.env.REDIS_HOST || "127.0.0.1",
        port: process.env.REDIS_PORT || 6379,
    };

export const startWorker = async () => {
    if (worker) {
        console.log("[WORKER] Worker is already running.");
        return;
    }

    console.log("[WORKER] Initializing Evolution API message worker...");

    worker = new Worker(
        "nextsms_prod_v1",
        async (job) => {
            const { messageId, businessId, campaignId, recipient, text, mediaUrl, variables, minDelay, maxDelay } = job.data;
            const startTime = Date.now();

            console.log(`\n[WORKER] [Job:${job.id}] 📨 Start processing for ${recipient} (Business: ${businessId})`);

            // 🔥 Mark worker as active
            wakeWorker();

            try {
                // 1. Fetch Business & Check Session Status via Evolution API
                const business = await Business.findById(businessId);
                if (!business) throw new Error("Business not found");

                const status = await evolutionService.getStatus(businessId);
                if (status !== 'open') {
                    console.log(`[WORKER] [Job:${job.id}] Session not open (Status: ${status}). Retrying...`);
                    throw new Error("RETRY_LATER: Session not connected in Gateway");
                }

                if (campaignId) {
                    const campaign = await Campaign.findById(campaignId);
                    if (campaign && campaign.status === 'paused') {
                        throw new Error("RETRY_LATER: Campaign paused");
                    }
                }

                // 2. Variable Replacement
                let processedText = text;
                if (variables && typeof variables === 'object') {
                    processedText = text.replace(/{{(\w+)}}/g, (match, key) => {
                        return variables[key] !== undefined ? variables[key] : match;
                    });
                }

                // 3. Recipient Formatting
                let cleanRecipient = recipient.toString().replace(/\D/g, "");
                if (cleanRecipient.length === 10) {
                    cleanRecipient = "91" + cleanRecipient;
                }

                // 4. Send Message via Evolution API
                console.log(`[WORKER] [Job:${job.id}] Dispatching to Evolution API...`);
                await evolutionService.sendMessage(businessId, cleanRecipient, processedText, mediaUrl);

                console.log(`[WORKER] [Job:${job.id}] ✅ Message sent to ${recipient} in ${Date.now() - startTime}ms`);

                // 5. Update Campaign & History
                if (campaignId) {
                    const campaign = await Campaign.findByIdAndUpdate(
                        campaignId,
                        { $inc: { sentCount: 1 } },
                        { new: true }
                    );

                    if (campaign && (campaign.sentCount + campaign.failedCount >= campaign.totalMessages)) {
                        await Campaign.updateOne({ _id: campaignId }, { status: 'completed' });
                    }
                }

                if (messageId) {
                    await Message.findByIdAndUpdate(messageId, {
                        status: "sent",
                        content: processedText,
                        sentAt: new Date(),
                    });
                } else {
                    await Message.create({
                        businessId,
                        campaignId: campaignId || null,
                        recipient,
                        content: processedText,
                        status: "sent",
                        sentAt: new Date(),
                    });
                }

            } catch (error) {
                const isTransient = error.message.includes("RETRY_LATER");
                if (isTransient) {
                    const delay = error.message.includes("Campaign") ? 60000 : 15000;
                    await job.moveToDelayed(Date.now() + delay);
                    return;
                }

                console.error(`[WORKER] [Job:${job.id}] PERMANENT ERROR:`, error.message);

                if (campaignId) {
                    const campaign = await Campaign.findByIdAndUpdate(
                        campaignId,
                        { $inc: { failedCount: 1 } },
                        { new: true }
                    );

                    if (campaign && (campaign.sentCount + campaign.failedCount >= campaign.totalMessages)) {
                        await Campaign.updateOne({ _id: campaignId }, { status: 'completed' });
                    }
                }

                // Refund credit
                await Business.findByIdAndUpdate(businessId, { $inc: { credits: 1 } });

                if (messageId) {
                    await Message.findByIdAndUpdate(messageId, {
                        status: "failed",
                        errorMessage: error.message,
                    });
                } else {
                    await Message.create({
                        businessId,
                        campaignId: campaignId || null,
                        recipient,
                        content: text || "N/A",
                        status: "failed",
                        errorMessage: error.message,
                    });
                }
                throw error;
            }

            // Anti-ban delay
            const delay = Math.floor(Math.random() * ((maxDelay || 10000) - (minDelay || 4000) + 1)) + (minDelay || 4000);
            await new Promise((r) => setTimeout(r, delay));
        },
        {
            connection,
            concurrency: 5,
            lockDuration: 60000,
            limiter: {
                max: 50,
                duration: 60000,
                groupKey: 'businessId'
            },
            removeOnComplete: { count: 100 },
            removeOnFail: { count: 100 }
        }
    );

    initializeWorkerManager(worker);
};

