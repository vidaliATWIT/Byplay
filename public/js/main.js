import { CHUNK_SIZE, config } from './constants.js';
import { addChatMessage, sendMessage } from './ui-controller.js';
//import { parseBlob } from 'music-metadata';

class MusicStreamingApp {
    constructor() {
        this.socket = null;
        this.selectedFile = null;
        this.receivedChunks = [];
        this.expectedChunks = 0;
        this.config = config; 

        this.isPlaying=false
        this.mediaLibraryFiles = [];
        this.remoteFilesList = [];
        this.peerConnection;
        this.dataChannel;
        this.mediaSource = null;
        this.sourceBuffer = null;
        this.audioQueue = [];
        this.isSourceBufferReady = false;
        this.totalBytesAppended = 0;
        
    }

    initSocket() {
        this.socket = io();
        this.socket.on('connect', () => {
            document.getElementById('myId').textContent = this.socket.id;
            document.getElementById('status').textContent = 'Status: Connected to server';
            document.getElementById('status').className = 'status connected';
            console.log('Connected to signaling server:', this.socket.id);
        });
        this.socket.on('disconnect', () => {
            document.getElementById('status').textContent = 'Status: Disconnected';
            document.getElementById('status').className = 'status disconnected';
            console.log('Disconnected from server');
        });
        
        // WebRTC Handlers
        this.socket.on('offer', this.handleOffer.bind(this));
        this.socket.on('answer', this.handleAnswer.bind(this));
        this.socket.on('ice-candidate', this.handleIceCandidate.bind(this));
    }
    
    setupEventListeners() {
        document.getElementById('messageInput').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                sendMessage();  
            }
        });
    }
    

    shareFileList() {
        if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
            alert('No connection available to share files');
            return;
        }
        
        if (this.mediaLibraryFiles.length === 0) {
            alert('No files selected to share');
            return;
        }
        
        const fileInfoList = this.mediaLibraryFiles.map((file, index) => ({
            index: index,
            name: file.name,
            size: file.size,
            type: file.type
        }));
        const message = {
            type: 'file-list',
            files: fileInfoList
        };
        
        this.dataChannel.send(JSON.stringify(message));
        console.log('Shared file list:', fileInfoList.length, 'files');
        addChatMessage(`📤 Shared ${fileInfoList.length} files with peer`);
    }

    requestFileList() {
        if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
            alert('No connection available to request files');
            return;
        }
        
        const message = {
            type: 'request-file-list'
        };
        
        this.dataChannel.send(JSON.stringify(message));
        console.log('Requested peer file list');
        addChatMessage('📋 Requested peer\'s file list');
    }

    displayRemoteFiles(files) {
        this.remoteFilesList = files;
        
        if (files.length === 0) {
            document.getElementById('remoteFilesList').innerHTML = 'Peer has no files to share';
            return;
        }
        
        let html = '';
        files.forEach((file, index) => {
            const sizeMB = (file.size / 1024 / 1024).toFixed(2);
            html += `
                <div style="display: flex; justify-content: space-between; align-items: center; margin: 5px 0; padding: 5px; border-bottom: 1px solid #ddd;">
                    <span>${file.name} (${sizeMB} MB)</span>
                    <button onclick="window.musicApp.requestFileStream(${index})" style="padding: 3px 8px;">Stream</button>
                </div>
            `;
        });
        
        document.getElementById('remoteFilesList').innerHTML = html;
        console.log('Displayed remote files with stream buttons:', files.length);
    }

    requestFileStream(fileIndex) {
        if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
            alert('No connection available');
            return;
        }
        
        const requestedFile = this.remoteFilesList[fileIndex];
        
        const message = {
            type: 'request-file-stream',
            fileIndex: fileIndex,
            fileName: requestedFile.name
        };
        
        this.dataChannel.send(JSON.stringify(message));
        console.log('Requested stream for:', requestedFile.name);
        addChatMessage(`📡 Requesting: ${requestedFile.name}`);
    }

    handleMediaFilesSelect() {
        const fileInput = document.getElementById('mediaFiles');
        const files = Array.from(fileInput.files);
        
        if (files.length === 0) {
            document.getElementById('libraryStatus').textContent = 'No files selected for sharing';
            document.getElementById('localFilesList').innerHTML = 'Select files above to build your shared library';
            return;
        }
        
        // Store files in our library
        this.mediaLibraryFiles = files;
        console.log(files)
        
        // Update status
        const totalSize = files.reduce((sum, file) => sum + file.size, 0);
        const totalSizeMB = (totalSize / 1024 / 1024).toFixed(2);
        
        document.getElementById('libraryStatus').textContent = 
            `Library: ${files.length} files (${totalSizeMB} MB total)`;
        
        // Display file list
        let fileListHTML = '';
        files.forEach((file, index) => {
            //console.log(parseBlob(file))
            const sizeMB = (file.size / 1024 / 1024).toFixed(2);
            fileListHTML += `<div>${file.name} (${sizeMB} MB)</div>`;
        });
        
        document.getElementById('localFilesList').innerHTML = fileListHTML;
        
        console.log('Media library updated:', files.length, 'files');
    }

    handleStreamRequest(fileIndex, fileName) {
        console.log('Handling stream request for file index:', fileIndex);
        
        // Check if we have the requested file
        if (fileIndex >= this.mediaLibraryFiles.length) {
            const errorMessage = {
                type: 'stream-error',
                message: `File not found: ${fileName}`
            };
            this.dataChannel.send(JSON.stringify(errorMessage));
            return;
        }
        
        const requestedFile = this.mediaLibraryFiles[fileIndex];
  
        this.selectedFile = requestedFile;
        console.log(this.selectedFile)

        addChatMessage(`📤 Streaming to peer: ${requestedFile.name}`);
        
        this.streamAudio();
        
        console.log('Started streaming:', requestedFile.name);
    }

    handleFileSelect() {
        const fileInput = document.getElementById('audioFile');
        const file = fileInput.files[0];
        
        if (file) {
            this.selectedFile = file;
            document.getElementById('fileInfo').textContent = 
                `Selected: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`;
  
            if (this.dataChannel && this.dataChannel.readyState === 'open') {
                document.getElementById('streamBtn').disabled = false;
            }
            
            console.log('File selected:', file.name, file.size, 'bytes');
        }
    }
    
    // Call this when your MSE playback starts
    onMSEPlaybackStart() {
        this.isPlaying = true;
        
        // Update track details
        const currentDetails = document.getElementById('trackDetails').textContent;
        document.getElementById('trackDetails').textContent = currentDetails.replace('Streaming:', 'Playing:');
    }
    streamAudio() {
        if (!this.selectedFile || !this.dataChannel || this.dataChannel.readyState !== 'open') {
            alert('Please select a file and establish P2P connection first');
            return;
        }
        
        console.log('Starting audio stream for:', this.selectedFile.name);
        addChatMessage(`Streaming: ${this.selectedFile.name} (${(this.selectedFile.size / 1024 / 1024).toFixed(2)} MB)`);
        
        // Send file metadata first
        const metadata = {
            type: 'file-start',
            name: this.selectedFile.name,
            size: this.selectedFile.size,
            mimeType: this.selectedFile.type,
            chunks: Math.ceil(this.selectedFile.size / CHUNK_SIZE),
            duration:'05:28',
        };
        
        this.dataChannel.send(JSON.stringify(metadata));
        console.log('Sent metadata:', metadata);
        
        // Start sending file chunks
        this.sendFileChunks();
    }

    sendFileChunks() {
        const reader = new FileReader();
        console.log(this.selectedFile);

        let offset = 0;
        let chunkIndex = 0;
        const totalChunks = Math.ceil(this.selectedFile.size / CHUNK_SIZE);

        const readNextChunk = () => {
            if (offset >= this.selectedFile.size) {
                const endMessage = { type: 'file-end' };
                this.dataChannel.send(JSON.stringify(endMessage));
                addChatMessage('File streaming complete!');
                document.getElementById('streamProgress').innerHTML =
                    `<div style="color: green;">✅ Streaming complete! Sent ${totalChunks} chunks</div>`;
                return;
            }

            const chunk = this.selectedFile.slice(offset, offset + CHUNK_SIZE);
            reader.readAsArrayBuffer(chunk);
        };

        reader.onload = (event) => {
            const chunkData = {
                type: 'file-chunk',
                index: chunkIndex,
                data: Array.from(new Uint8Array(event.target.result))
            };

            this.dataChannel.send(JSON.stringify(chunkData));
            const progress = ((chunkIndex + 1) / totalChunks * 100).toFixed(1);
            document.getElementById('streamProgress').innerHTML =
                `<div>📤 Sending: ${progress}% (${chunkIndex + 1}/${totalChunks} chunks)</div>`;

            //console.log(`Sent chunk ${chunkIndex + 1}/${totalChunks}`);

            offset += CHUNK_SIZE;
            chunkIndex++;

            setTimeout(readNextChunk, 10);
        };

        reader.onerror = (error) => {
            console.error('Error reading file chunk:', error);
            addChatMessage('Error streaming file!');
        };

        readNextChunk();
    }

    async connect() {
        
        const targetId = document.getElementById('targetId').value.trim();
        if (!targetId) {
            alert('Please enter a peer ID');
            return;
        }

        console.log('=== CONNECT DEBUG ===');
        console.log('Creating WebRTC connection to:', targetId);
        console.log('this.config:', this.config);
        console.log('this.socket connected:', this.socket?.connected);
        
        addChatMessage('Connecting to peer...');
        
        // Create peer connection
        this.peerConnection = new RTCPeerConnection(this.config);
        
        // Add connection monitoring
        this.peerConnection.onconnectionstatechange = () => {
            console.log('Connection state:', this.peerConnection.connectionState);
        };
        
        this.peerConnection.oniceconnectionstatechange = () => {
            console.log('ICE connection state:', this.peerConnection.iceConnectionState);
        };

        console.log('Creating WebRTC connection to:', targetId);
        addChatMessage('Connecting to peer...');
        
        // Create peer connection
        this.peerConnection = new RTCPeerConnection(this.config);
        
        // Create data channel
        this.dataChannel = this.peerConnection.createDataChannel('chat');
        this.setupDataChannel();

        // Handle ICE candidates
        this.peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                console.log('Generated ICE candidate:', event.candidate.candidate);
                this.socket.emit('ice-candidate', {
                    candidate: event.candidate,
                    target: targetId // or data.from
                });
            }
        };

        // Create and send offer
        try {
            const offer = await this.peerConnection.createOffer();
            await this.peerConnection.setLocalDescription(offer);
            
            this.socket.emit('offer', {
                offer: offer,
                target: targetId
            });
            
            console.log('Offer sent to', targetId);
        } catch (error) {
            console.error('Error creating offer:', error);
            addChatMessage('Failed to connect!');
        }
    }

    setupDataChannel() {
        console.log('=== SETUP DATA CHANNEL ===');
        console.log('dataChannel exists:', !!this.dataChannel);
        console.log('dataChannel readyState:', this.dataChannel?.readyState);
        
        this.dataChannel.onopen = () => {
            console.log('Data channel opened!');
            document.getElementById('status').textContent = 'Status: P2P Connected!';
            document.getElementById('messageInput').disabled = false;
            document.getElementById('sendBtn').disabled = false;
            // Enable the new sharing buttons
            document.getElementById('shareBtn').disabled = false;
            document.getElementById('requestBtn').disabled = false;
            // Enable audio streaming if file is selected
            if (this.selectedFile) {
                document.getElementById('streamBtn').disabled = false;
            }
            
            addChatMessage('P2P connection established! You can now chat and stream audio.');
        };
        
        this.dataChannel.onmessage = (event) => {
            //console.log('Data channel message received:', event.data);
            try {
                // Try to parse as JSON (for file data)
                //console.log('Parsed as JSON event')
                const data = JSON.parse(event.data);
                this.handleFileMessage(data);
            } catch (e) {
                // If not JSON, treat as regular chat message
                console.log('Received chat message:', event.data);
                addChatMessage(event.data, 'peer');
            }
        };

        this.dataChannel.onclose = () => {
            console.log('Data channel closed!'); // Add this log
            addChatMessage('Connection closed.');
            document.getElementById('messageInput').disabled = true;
            document.getElementById('sendBtn').disabled = true;
            document.getElementById('streamBtn').disabled = true;
        };
        
        this.dataChannel.onerror = (error) => {  // Add error handler
            console.error('Data channel error:', error);
        };
    }

    handleFileMessage(data) {
        // Handle new message types for file sharing
        if (data.type === 'file-list') {
            console.log('Received peer file list:', data.files.length, 'files');
            this.displayRemoteFiles(data.files);
            addChatMessage(`📥 Received ${data.files.length} files from peer`);
            return;
        }
        
        if (data.type === 'request-file-list') {
            console.log('Peer requested our file list');
            this.shareFileList();
            return;
        }

        if (data.type === 'request-file-stream') {
            console.log('Peer requested stream for:', data.fileName);
            this.handleStreamRequest(data.fileIndex, data.fileName);
            return;
        }
        
        if (data.type === 'stream-error') {
            console.log('Stream error:', data.message);
            addChatMessage(`❌ ${data.message}`);
            return;
        }

        if (data.type === 'file-start') {
            console.log('Receiving file:', data.name);
            addChatMessage(`📥 Streaming: ${data.name} (${(data.size / 1024 / 1024).toFixed(2)} MB)`);
            console.log('Trying to call setupMediaSource')
            // Reset state
            this.receivedChunks = [];
            this.isPlaying = false;
            this.audioQueue = [];
            this.expectedChunks=data.chunks
        
            this.totalBytesAppended = 0;
            // Setup Media Source Extensions
            this.setupMediaSource(data.mimeType);
            //this.mediaSource.duration='5:28'
            
            document.getElementById('streamProgress').innerHTML = 
                `<div>📥 Initializing stream: ${data.name}...</div>`;
                
        } else if (data.type === 'file-chunk') {
            this.receivedChunks[data.index] = new Uint8Array(data.data);
            
            const chunksReceived = this.receivedChunks.filter(chunk => chunk).length;
            const progress = (chunksReceived / this.expectedChunks * 100).toFixed(1);
            console.log(chunksReceived, this.expectedChunks);
            document.getElementById('streamProgress').innerHTML = 
                `<div>📥 Streaming: ${progress}% - Playing in real-time</div>`;
                
            //console.log(`Received chunk ${data.index + 1}/${this.expectedChunks}`);
            
            // Add chunk to streaming buffer immediately
            if (this.receivedChunks[data.index]) {
                this.appendChunkToStream(this.receivedChunks[data.index]);
            }
            
        } else if (data.type === 'file-end') {
            console.log('Stream complete!');
            addChatMessage('📥 Stream complete - continuing playback');
            
            if (this.mediaSource && this.mediaSource.readyState === 'open') {
                this.mediaSource.endOfStream();
            }
            
            document.getElementById('streamProgress').innerHTML = 
                `<div style="color: green;">✅ Stream complete - full audio available</div>`;
        }
    }

    setupMediaSource(mimeType) {
        console.log('SetupMediaSource')
        // Check MSE support
        const supportedType = this.getSupportedMimeType(mimeType);
        if (!supportedType) {
            addChatMessage('❌ Media Source Extensions not supported for this audio type');
            this.fallbackToSimpleStreaming();
            return;
        }
        
        console.log('Setting up MSE with type:', supportedType);
        
        this.mediaSource = new MediaSource();
        const audioPlayer = document.getElementById('audioPlayer');
        audioPlayer.src = URL.createObjectURL(this.mediaSource);
        
        this.mediaSource.addEventListener('sourceopen', () => {
            console.log('MediaSource opened');
            
            try {
                this.sourceBuffer = this.mediaSource.addSourceBuffer(supportedType);
                this.isSourceBufferReady = true;
                
                this.sourceBuffer.addEventListener('updateend', () => {
                    // Process next chunk in queue
                    this.processAudioQueue();
                });
                
                this.sourceBuffer.addEventListener('error', (e) => {
                    console.error('SourceBuffer error:', e);
                });
                
            } catch (error) {
                console.error('Error creating SourceBuffer:', error);
                this.fallbackToSimpleStreaming();
            }
        });
        
        this.mediaSource.addEventListener('sourceended', () => {
            console.log('MediaSource ended');
        });
        
        this.mediaSource.addEventListener('error', (e) => {
            console.error('MediaSource error:', e);
            this.fallbackToSimpleStreaming();
        });
    }

    getSupportedMimeType(originalType) {
        const types = [
            originalType,
            'audio/mpeg',
            'audio/mp4',
            'audio/webm; codecs="opus"',
            'audio/webm; codecs="vorbis"'
        ];
        
        for (let type of types) {
            if (type && MediaSource.isTypeSupported(type)) {
                return type;
            }
        }
        
        return null;
    }

    appendChunkToStream(chunkData) {
        if (!this.isSourceBufferReady || !this.sourceBuffer) {
            // Queue chunk for later
            this.audioQueue.push(chunkData);
            return;
        }
        
        if (this.sourceBuffer.updating) {
            // SourceBuffer is busy, queue this chunk
            this.audioQueue.push(chunkData);
            return;
        }
        
        try {
            this.sourceBuffer.appendBuffer(chunkData.buffer);
            this.totalBytesAppended += chunkData.length;
            console.log(`Appended ${chunkData.length} bytes to stream (total: ${this.totalBytesAppended})`);
        } catch (error) {
            console.error('Error appending to SourceBuffer:', error);
            // Queue for retry
            this.audioQueue.push(chunkData);
        }
    }

    processAudioQueue() {
        if (this.audioQueue.length === 0 || !this.sourceBuffer || this.sourceBuffer.updating) {
            return;
        }
        
        const nextChunk = this.audioQueue.shift();
        this.appendChunkToStream(nextChunk);
    }

    startMSEPlayback() {
        if (this.isPlaying) return;
        
        const audioPlayer = document.getElementById('audioPlayer');
        audioPlayer.disabled = false;
        this.isPlaying = true;
        
        console.log('Starting MSE playback...');
        addChatMessage('🎵 Real-time streaming started!');
        
        audioPlayer.play().catch(e => {
            console.log('Auto-play prevented - user needs to click play');
            addChatMessage('🎵 Stream ready - click play to start');
        });
        this.onMSEPlaybackStart();
    }

    fallbackToSimpleStreaming() {
        console.log('Falling back to simple streaming');
        addChatMessage('⚠️ Using simple streaming mode');
    }

    async handleOffer(data) {
        console.log('=== HANDLE OFFER DEBUG ===');
        console.log('Received offer from:', data.from);
        console.log('this.config exists:', !!this.config);
        console.log('this.config value:', this.config);
        
        addChatMessage('Incoming connection...');
        
        // Create peer connection
        this.peerConnection = new RTCPeerConnection(this.config);
        console.log('Created peerConnection:', !!this.peerConnection);
        
        this.peerConnection.onconnectionstatechange = () => {
            console.log('Connection state:', this.peerConnection.connectionState);
        };

        
        this.peerConnection.oniceconnectionstatechange = () => {
            console.log('ICE connection state:', this.peerConnection.iceConnectionState);
        };
        console.log('Received offer from:', data.from);
        addChatMessage('Incoming connection...');

        this.peerConnection = new RTCPeerConnection(this.config);
        
        this.peerConnection.ondatachannel = (event) => {
            this.dataChannel = event.channel;
            this.setupDataChannel();
        };

        // Handle ICE candidates
        this.peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                this.socket.emit('ice-candidate', {
                    candidate: event.candidate,
                    target: targetId 
                });
            }
        };

        try {
            await this.peerConnection.setRemoteDescription(data.offer);
            const answer = await this.peerConnection.createAnswer();
            await this.peerConnection.setLocalDescription(answer);
            
            this.socket.emit('answer', {
                answer: answer,
                target: data.from
            });
            
            console.log('Answer sent to', data.from);
        } catch (error) {
            console.error('Error handling offer:', error);
            addChatMessage('Failed to accept connection!');
        }
    }

    async handleAnswer(data) {
        console.log('Received answer from:', data.from);
        try {
            await this.peerConnection.setRemoteDescription(data.answer);
        } catch (error) {
            console.error('Error handling answer:', error);
        }
    }

    async handleIceCandidate(data) {
        console.log('Received ICE candidate from:', data.from);
        console.log('Candidate details:', data.candidate?.candidate);
        
        try {
            await this.peerConnection.addIceCandidate(data.candidate);
            console.log('Successfully added ICE candidate');
        } catch (error) {
            console.error('Error adding ICE candidate:', error);
        }
}
}

document.addEventListener('DOMContentLoaded', () => {
    const app = new MusicStreamingApp();
    app.initSocket()
    window.musicApp = app;
    
    console.log('Music Streaming App initialized');
});