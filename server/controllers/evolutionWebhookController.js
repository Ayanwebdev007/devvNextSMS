import asyncHandler from "express-async-handler";
import { Business } from "../models/business.model.js";
import { Message } from "../models/message.model.js";
import { Activity } from "../models/activity.model.js";

/**
 * Handle incoming webhooks from Evolution API
 */
export const handleEvolutionWebhook = asyncHandler(async (req, res) => {
    const { event, data, instance } = req.body;
    const businessId = instance; // Evolution uses instanceName which we set as businessId

    console.log(`[EVOLUTION-WEBHOOK] Event: ${event} for Business: ${businessId}`);

    try {
        switch (event) {
            case 'connection.update':
                const state = data.state; // 'open', 'connecting', 'close', etc.
                let displayStatus = "disconnected";
                if (state === 'open') displayStatus = "connected";
                if (state === 'connecting') displayStatus = "initializing";

                await Business.findByIdAndUpdate(businessId, { sessionStatus: displayStatus });

                await Activity.create({
                    businessId,
                    event: 'connection_update',
                    details: `Session status changed to ${displayStatus} (Gateway: ${state})`
                });
                break;

            case 'messages.upsert':
                // Track message activity for possible rate limiting or UI updates
                // and handle auto-replies if needed
                if (!data.key.fromMe) {
                    console.log(`[EVOLUTION-WEBHOOK] Incoming message from ${data.key.remoteJid}`);
                }
                break;

            case 'send.message':
                // Optional: track successful sends from gateway if they come in via webhook
                break;
        }

        res.status(200).send('OK');
    } catch (error) {
        console.error(`[EVOLUTION-WEBHOOK] Error:`, error.message);
        res.status(500).send('Error');
    }
});
