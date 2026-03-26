const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const rooms = {};
const socketToRoom = {}; // Maps a socket.id to a roomCode

function generateRoomCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let code = '';
    for (let i = 0; i < 5; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    return code;
}

io.on('connection', (socket) => {
    
    // --- LOBBY MATCHMAKING ---
    socket.on('createGame', () => {
        const roomCode = generateRoomCode();
        rooms[roomCode] = { players: [socket.id], host: socket.id };
        socketToRoom[socket.id] = roomCode;
        
        socket.join(roomCode);
        socket.emit('gameCreated', { roomCode, playerId: 1 });
        console.log(`[+] Room ${roomCode} created by Host.`);
    });

    socket.on('joinGame', (roomCode) => {
        roomCode = roomCode.toUpperCase();
        if (rooms[roomCode]) {
            if (rooms[roomCode].players.length >= 8) {
                socket.emit('errorMsg', 'This room is full!');
                return;
            }
            rooms[roomCode].players.push(socket.id);
            socketToRoom[socket.id] = roomCode;
            socket.join(roomCode);
            
            const playerId = rooms[roomCode].players.length;
            socket.emit('gameJoined', { roomCode, playerId });
            io.to(rooms[roomCode].host).emit('playerJoined', playerId);
            console.log(`[>] Player ${playerId} joined Room ${roomCode}`);
        } else {
            socket.emit('errorMsg', 'Room not found! Check the code.');
        }
    });


    // --- THE GAMEPLAY ROUTER ---
    
    // 1. Host takes a snapshot of the game and sends it to everyone
    socket.on('hostSyncState', (stateData) => {
        const roomCode = socketToRoom[socket.id];
        if (roomCode && rooms[roomCode].host === socket.id) {
            // Broadcast to everyone in the room EXCEPT the host
            socket.to(roomCode).emit('syncState', stateData);
        }
    });

    // 2. A Guest clicks a button, we forward their request to the Host
    socket.on('guestAction', (actionData) => {
        const roomCode = socketToRoom[socket.id];
        if (roomCode) {
            const hostId = rooms[roomCode].host;
            // Anti-Cheat: We force the playerId to be their actual socket index
            const actualPlayerId = rooms[roomCode].players.indexOf(socket.id) + 1;
            
            io.to(hostId).emit('processGuestAction', { ...actionData, playerId: actualPlayerId });
        }
    });

    // Cleanup when someone rage-quits
    socket.on('disconnect', () => {
        const roomCode = socketToRoom[socket.id];
        if (roomCode) {
            if (rooms[roomCode].host === socket.id) {
                socket.to(roomCode).emit('errorMsg', 'Host disconnected. Game over.');
                delete rooms[roomCode];
            }
        }
        delete socketToRoom[socket.id];
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server is successfully running! Open http://localhost:${PORT} in your browser.`);
});