const express = require("express");
const http = require("http");
const crypto = require("crypto");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: false } });
const PORT = process.env.PORT || 3000;

// Serve the website. Room IDs are random, short-lived and held only in memory.
app.use(express.static("public", { extensions: ["html"] }));
app.get("/api/room", (_req, res) => {
  const roomId = crypto.randomBytes(18).toString("base64url");
  res.setHeader("Cache-Control", "no-store");
  res.json({ roomId });
});

const roomMembers = new Map();
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const roomCreated = new Map();

io.on("connection", (socket) => {
  socket.on("join-room", ({ roomId } = {}, reply = () => {}) => {
    if (typeof roomId !== "string" || !/^[A-Za-z0-9_-]{20,40}$/.test(roomId)) {
      return reply({ ok: false, error: "Link phòng không hợp lệ." });
    }

    const createdAt = roomCreated.get(roomId);
    if (createdAt && Date.now() - createdAt > ROOM_TTL_MS) {
      roomMembers.delete(roomId);
      roomCreated.delete(roomId);
    }

    let members = roomMembers.get(roomId);
    if (!members) {
      members = new Set();
      roomMembers.set(roomId, members);
      roomCreated.set(roomId, Date.now());
    }

    if (members.size >= 2) return reply({ ok: false, error: "Phòng đã đủ 2 người." });

    members.add(socket.id);
    socket.join(roomId);
    socket.data.roomId = roomId;
    reply({ ok: true, initiator: members.size === 1 });

    if (members.size === 2) {
      socket.to(roomId).emit("peer-joined");
    }
  });

  socket.on("signal", ({ roomId, data } = {}) => {
    if (socket.data.roomId !== roomId || !data || typeof data !== "object") return;
    socket.to(roomId).emit("signal", data);
  });

  socket.on("leave-room", () => leave(socket));
  socket.on("disconnect", () => leave(socket));
});

function leave(socket) {
  const roomId = socket.data.roomId;
  if (!roomId) return;
  socket.to(roomId).emit("peer-left");
  socket.leave(roomId);
  const members = roomMembers.get(roomId);
  if (members) {
    members.delete(socket.id);
    if (members.size === 0) {
      roomMembers.delete(roomId);
      roomCreated.delete(roomId);
    }
  }
  socket.data.roomId = null;
}

server.listen(PORT, () => console.log(`Call Video An Toàn listening on ${PORT}`));