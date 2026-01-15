import axios from 'axios';

const EVOLUTION_URL = process.env.EVOLUTION_API_URL || 'http://localhost:8080';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || 'your_api_key';

/**
 * Service to handle communication with the Evolution API Gateway
 */
class EvolutionService {
    constructor() {
        this.client = axios.create({
            baseURL: EVOLUTION_URL,
            headers: {
                'Content-Type': 'application/json',
                'apikey': EVOLUTION_API_KEY
            }
        });
    }

    /**
     * Create or fetch a WhatsApp instance
     * @param {string} instanceName - Use businessId as instance name
     */
    async createInstance(instanceName) {
        try {
            // 1. Check if instance already exists
            const instances = await this.client.get('/instance/fetchInstances');
            const exists = instances.data.find(i => i.instanceName === instanceName);

            if (exists) {
                console.log(`[EVOLUTION] Instance ${instanceName} already exists.`);
                return exists;
            }

            // 2. Create new instance
            const response = await this.client.post('/instance/create', {
                instanceName: instanceName,
                token: instanceName, // Using businessId as internal token for simplicity
                qrcode: true,
                number: '',
                integration: 'WHATSAPP-BAILEYS'
            });

            console.log(`[EVOLUTION] Instance ${instanceName} created.`);
            return response.data;
        } catch (error) {
            console.error(`[EVOLUTION] Create instance error:`, error.response?.data || error.message);
            throw error;
        }
    }

    /**
     * Get QR Code for an instance
     */
    async getQrCode(instanceName) {
        try {
            const response = await this.client.get(`/instance/connect/${instanceName}`);
            // Evolution returns base64 QR in response.base64
            return {
                base64: response.data.base64,
                pairingCode: response.data.code
            };
        } catch (error) {
            console.error(`[EVOLUTION] Get QR error:`, error.response?.data || error.message);
            throw error;
        }
    }

    /**
     * Get instance status
     */
    async getStatus(instanceName) {
        try {
            const response = await this.client.get(`/instance/connectionState/${instanceName}`);
            // States: 'open', 'connecting', 'close', 'refused'
            return response.data.instance.state;
        } catch (error) {
            // If instance doesn't exist, it's effectively disconnected
            if (error.response?.status === 404) return 'disconnected';
            console.error(`[EVOLUTION] Get status error:`, error.response?.data || error.message);
            return 'error';
        }
    }

    /**
     * Logout and delete instance
     */
    async deleteInstance(instanceName) {
        try {
            await this.client.delete(`/instance/logout/${instanceName}`);
            await this.client.delete(`/instance/delete/${instanceName}`);
            console.log(`[EVOLUTION] Instance ${instanceName} deleted.`);
            return true;
        } catch (error) {
            console.error(`[EVOLUTION] Delete instance error:`, error.response?.data || error.message);
            return false;
        }
    }

    /**
     * Send text or media message
     */
    async sendMessage(instanceName, number, text, mediaUrl = null) {
        try {
            // Ensure number has @s.whatsapp.net or @g.us
            const jid = number.includes('@') ? number : `${number}@s.whatsapp.net`;

            if (mediaUrl) {
                return await this.client.post(`/message/sendMedia/${instanceName}`, {
                    number: jid,
                    media: mediaUrl,
                    mediatype: 'image', // Default to image, can be expanded
                    caption: text,
                    delay: 1200
                });
            }

            return await this.client.post(`/message/sendText/${instanceName}`, {
                number: jid,
                text: text,
                delay: 1200,
                linkPreview: true
            });
        } catch (error) {
            console.error(`[EVOLUTION] Send message error:`, error.response?.data || error.message);
            throw error;
        }
    }
}

export const evolutionService = new EvolutionService();
