import React, { useState, useEffect } from 'react';

function App() {
    const [businessId, setBusinessId] = useState('demo-user');
    const [status, setStatus] = useState('disconnected');
    const [qrCode, setQrCode] = useState(null);
    const [message, setMessage] = useState('');
    const [recipient, setRecipient] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        checkStatus();
    }, [businessId]);

    const checkStatus = async () => {
        try {
            const res = await fetch(`http://localhost:5000/api/session/status?businessId=${businessId}`);
            const data = await res.json();
            setStatus(data.status);
        } catch (e) { setStatus('error'); }
    };

    const handleConnect = async () => {
        setLoading(true);
        try {
            const res = await fetch('http://localhost:5000/api/session/connect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ businessId })
            });
            const data = await res.json();
            setQrCode(data.qrCodeUrl);
        } finally { setLoading(false); }
    };

    const handleSendMessage = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            const res = await fetch('http://localhost:5000/api/message/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ businessId, recipient, text: message })
            });
            const data = await res.json();
            alert(data.success ? 'Sent!' : 'Failed');
        } finally { setLoading(false); }
    };

    return (
        <div style={{ padding: '20px', fontFamily: 'sans-serif', maxWidth: '400px', margin: 'auto' }}>
            <h1>WhatsApp Lite</h1>

            <div style={{ border: '1px solid #ccc', padding: '15px', borderRadius: '8px' }}>
                <h3>Connection Status: <span style={{ color: status === 'connected' ? 'green' : 'red' }}>{status}</span></h3>
                {status !== 'connected' && (
                    <button onClick={handleConnect} disabled={loading}>{loading ? 'Generating QR...' : 'Connect WhatsApp'}</button>
                )}
                {qrCode && <div style={{ marginTop: '10px' }}><img src={qrCode} width="200" alt="QR" /><p>Scan this QR</p></div>}
            </div>

            {status === 'connected' && (
                <form onSubmit={handleSendMessage} style={{ marginTop: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <h3>Send Message</h3>
                    <input placeholder="Recipient (e.g. 919876543210)" value={recipient} onChange={e => setRecipient(e.target.value)} required />
                    <textarea placeholder="Message" value={message} onChange={e => setMessage(e.target.value)} required />
                    <button type="submit" disabled={loading}>Send Now</button>
                </form>
            )}
        </div>
    );
}

export default App;
