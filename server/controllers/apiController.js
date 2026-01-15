import { evolutionService } from '../services/evolution.service.js';

export const sendSimpleMessage = asyncHandler(async (req, res) => {
    // Support both GET (query) and POST (body)
    const receiver = req.query.receiver || req.body?.receiver;
    const msgtext = req.query.msgtext || req.body?.msgtext;
    const mediaUrl = req.query.mediaUrl || req.body?.mediaUrl;

    const businessId = req.business._id;

    if (!receiver || !msgtext) {
        return res.status(400).json({
            status: 'error',
            message: 'Parameters "receiver" and "msgtext" are required.'
        });
    }

    // ATOMIC RESERVATION: Deduct 1 credit immediately to prevent concurrent spending loopholes
    const currentBusiness = await Business.findOneAndUpdate(
        { _id: businessId, credits: { $gt: 0 } },
        { $inc: { credits: -1 } },
        { new: true }
    );

    if (!currentBusiness) {
        return res.status(403).json({
            message: "Insufficient credits or business not found.",
        });
    }

    if (currentBusiness.sessionStatus !== 'connected') {
        return res.status(400).json({
            status: 'error',
            message: 'WhatsApp session is not active. Please connect your device first.'
        });
    }

    // 🔥 Automatic Gateway connection check
    const state = await evolutionService.getStatus(businessId.toString());
    if (state !== 'open') {
        console.log(`[API] Session not ready for ${businessId}. Current state: ${state}`);

        // If disconnected, try to auto-init instance (don't wait for scan here, just ensure instance exists)
        if (state === 'disconnected') {
            await evolutionService.createInstance(businessId.toString());
        }

        return res.status(503).json({
            status: 'error',
            message: 'WhatsApp session is not active. Please connect via dashboard.'
        });
    }

    // 🔴 CRITICAL FIX: Create DB record so API messages show in Dashboard History
    const messageRecord = await Message.create({
        businessId: businessId.toString(),
        recipient: receiver,
        content: msgtext,
        status: "queued"
    });

    try {
        // UNIFIED JOB NAMING: send_${businessId}
        await messageQueue.add(`send_${businessId.toString()}`, {
            messageId: messageRecord._id.toString(),
            businessId: businessId.toString(),
            recipient: receiver,
            text: msgtext,
            mediaUrl: mediaUrl,
        }, {
            attempts: 3,
            backoff: { type: 'exponential', delay: 5000 },
            removeOnComplete: 100,
            removeOnFail: 200
        });

        // 🔥 Wake worker to process API job immediately
        wakeWorker();

        res.status(202).json({
            status: 'success',
            message: 'Message has been queued for sending.',
            messageId: messageRecord._id
        });

    } catch (error) {
        console.error(`Failed to queue simple API message for business ${businessId}:`, error);

        // Update DB record as failed if queue injection fails
        await Message.findByIdAndUpdate(messageRecord._id, {
            status: 'failed',
            errorMessage: 'Queue injection failed: ' + error.message
        });

        res.status(500).json({ status: 'error', message: 'Failed to queue message.' });
    }
});

