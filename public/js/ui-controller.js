function addChatMessage(message, sender = 'system') {
    const chatDiv = document.getElementById('chatMessages');
    const messageDiv = document.createElement('div');
    const timestamp = new Date().toLocaleTimeString();
    
    if (sender === 'system') {
        messageDiv.style.color = '#666';
        messageDiv.style.fontStyle = 'italic';
        messageDiv.textContent = `${timestamp}: ${message}`;
    } else if (sender === 'me') {
        messageDiv.style.color = '#007bff';
        messageDiv.textContent = `${timestamp} Me: ${message}`;
    } else {
        messageDiv.style.color = '#333';
        messageDiv.textContent = `${timestamp} Peer: ${message}`;
    }
    
    chatDiv.appendChild(messageDiv);
    chatDiv.scrollTop = chatDiv.scrollHeight;
}

function sendMessage() {
    const input = document.getElementById('messageInput');
    const message = input.value.trim();
    
    if (message && dataChannel && dataChannel.readyState === 'open') {
        dataChannel.send(message);
        addChatMessage(message, 'me');
        input.value = '';
        console.log('Sent message:', message);
    }
}

export {sendMessage, addChatMessage}