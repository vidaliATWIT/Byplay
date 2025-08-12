const express = require('express');
const http = require('http');
const socketIo = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

const PORT = 3000;

// Serve static files (we'll add an HTML file next)
app.use(express.static('public'));

app.get('/', (req, res) => {
    res.sendFile(__dirname + '/public/index.html');
});

// Handle WebRTC signaling
io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);

    // Relay WebRTC offers
    socket.on('offer', (data) => {
        console.log('Relaying offer from', socket.id, 'to', data.target);
        socket.to(data.target).emit('offer', {
            offer: data.offer,
            from: socket.id
        });
    });

    // Relay WebRTC answers
    socket.on('answer', (data) => {
        console.log('Relaying answer from', socket.id, 'to', data.target);
        socket.to(data.target).emit('answer', {
            answer: data.answer,
            from: socket.id
        });
    });

    // Relay ICE candidates
    socket.on('ice-candidate', (data) => {
        console.log('Relaying ICE candidate from', socket.id, 'to', data.target);
        socket.to(data.target).emit('ice-candidate', {
            candidate: data.candidate,
            from: socket.id
        });
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
    });
});

server.listen(PORT, () => {
    console.log(`Signaling server running at http://localhost:${PORT}`);
});