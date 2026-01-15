import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema({
    businessId: { type: String, required: true, unique: true },
    status: { type: String, default: 'disconnected' },
    lastConnected: { type: Date },
    instanceName: { type: String }
}, { timestamps: true });

const messageSchema = new mongoose.Schema({
    businessId: { type: String, required: true },
    recipient: { type: String, required: true },
    text: { type: String, required: true },
    status: { type: String, default: 'sent' },
    messageId: { type: String }
}, { timestamps: true });

export const Session = mongoose.model('Session', sessionSchema);
export const Message = mongoose.model('Message', messageSchema);
