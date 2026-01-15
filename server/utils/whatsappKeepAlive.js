/**
 * WhatsApp Keep-Alive (Gateway Edition)
 * 
 * Monitored daily at 3 AM server time.
 * Since sessions are managed by Evolution API, we just log the status.
 */

import cron from 'node-cron';
import { Business } from '../models/business.model.js';
import { evolutionService } from '../services/evolution.service.js';

console.log('[KEEP-ALIVE] Evolution API status monitor scheduler initialized');

// Run daily at 3 AM
cron.schedule('0 3 * * *', async () => {
    console.log('[KEEP-ALIVE] 💚 Running daily session health check via Gateway...');

    try {
        const connectedInDB = await Business.find({ sessionStatus: 'connected' });
        console.log(`[KEEP-ALIVE] Found ${connectedInDB.length} sessions marked as connected in DB.`);

        for (const business of connectedInDB) {
            const bId = business._id.toString();
            const status = await evolutionService.getStatus(bId);

            if (status !== 'open') {
                console.warn(`[KEEP-ALIVE] ⚠️ Session ${bId} is marked CONNECTED in DB but Gateway says ${status}`);
                // Optional: we could auto-update DB here
                // await Business.findByIdAndUpdate(bId, { sessionStatus: 'disconnected' });
            } else {
                console.log(`[KEEP-ALIVE] ✅ Session ${bId} is verified healthy in Gateway.`);
            }
        }
    } catch (err) {
        console.error('[KEEP-ALIVE] Error during health check:', err.message);
    }
});

export default {
    runManualCheck: async () => {
        console.log('[KEEP-ALIVE] Manual check triggered');
    }
};

