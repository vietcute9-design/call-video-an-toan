const $ = (id) => document.getElementById(id);
const home = $("home"), call = $("call");
let socket, pc, localStream, roomId, isInitiator = false, pendingCandidates = [];

function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}
function setStatus(message) { $("callStatus").textContent = message; }
function showCall() { home.classList.add("hidden"); call.classList.remove("hidden"); }
function showHome() { call.classList.add("hidden"); home.classList.remove("hidden"); }

 else {
  $("createBtn").addEventListener("click", async () => {
    $("createBtn").disabled = true;
    try {
      const response = await fetch("/api/room", { cache: "no-store" });
      if (!response.ok) throw new Error("Không tạo được phòng.");
      const data = await response.json();
      roomId = data.roomId;
      const link = `${location.origin}/?room=${encodeURIComponent(roomId)}`;
      $("inviteLink").value = link;
      $("shareArea").classList.remove("hidden");
      $("enterBtn").onclick = () => startCall(roomId);
    } catch (e) { toast(e.message || "Có lỗi xảy ra."); }
    finally { $("createBtn").disabled = false; }
  });
}

$("copyBtn").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("inviteLink").value); toast("Đã sao chép đường link."); }
  catch { $("inviteLink").select(); document.execCommand("copy"); toast("Đã sao chép đường link."); }
});

async function startCall(id) {
  if (!navigator.mediaDevices?.getUserMedia) {
    toast("Camera cần HTTPS. Hãy mở website bằng đường link bảo mật HTTPS."); return;
  }
  roomId = id; showCall(); setStatus("Đang xin quyền camera…");
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user" } });
    $("localVideo").srcObject = localStream;
    $("localPlaceholder").classList.add("hidden");
    connectSocket();
  } catch (err) {
    setStatus("Chưa bật được camera/micro");
    toast(err.name === "NotAllowedError" ? "Bạn cần cho phép trình duyệt dùng camera và micro." : "Không truy cập được camera hoặc micro.");
  }
}

function connectSocket() {
  socket = io();
  socket.on("connect", () => {
    socket.emit("join-room", { roomId }, async (result) => {
      if (!result?.ok) { setStatus(result?.error || "Không vào được phòng."); toast(result?.error || "Không vào được phòng."); return; }
      isInitiator = result.initiator;
      setStatus(isInitiator ? "Đang chờ người kia…" : "Đang kết nối…");
      if (!isInitiator) await makePeerConnection(false);
    });
  });
  socket.on("peer-joined", async () => {
    setStatus("Người kia đã tham gia · Đang kết nối…");
    if (isInitiator) await makePeerConnection(true);
  });
  socket.on("signal", async (data) => {
    if (!pc) await makePeerConnection(false);
    try {
      if (data.description) {
        await pc.setRemoteDescription(data.description);
        for (const c of pendingCandidates) await pc.addIceCandidate(c);
        pendingCandidates = [];
        if (data.description.type === "offer") {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit("signal", { roomId, data: { description: pc.localDescription } });
        }
      } else if (data.candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
        else pendingCandidates.push(data.candidate);
      }
    } catch (e) { console.error(e); setStatus("Kết nối bị gián đoạn"); }
  });
  socket.on("peer-left", () => {
    $("remoteVideo").srcObject = null; $("remotePlaceholder").classList.remove("hidden");
    setStatus("Người kia đã rời cuộc gọi.");
    if (pc) { pc.close(); pc = null; }
  });
  socket.on("disconnect", () => setStatus("Mất kết nối với máy chủ"));
}

async function makePeerConnection(offerer) {
  if (pc) return;
  pc = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
    ]
  });
  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
  pc.ontrack = (event) => {
    $("remoteVideo").srcObject = event.streams[0];
    $("remotePlaceholder").classList.add("hidden");
    setStatus("Đang gọi · Kết nối trực tiếp");
  };
  pc.onicecandidate = (event) => {
    if (event.candidate) socket.emit("signal", { roomId, data: { candidate: event.candidate } });
  };
  pc.onconnectionstatechange = () => {
    if (pc?.connectionState === "connected") setStatus("Đang gọi · Đã kết nối");
    if (pc?.connectionState === "failed") setStatus("Không thể kết nối · Thử lại sau");
  };
  if (offerer) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit("signal", { roomId, data: { description: pc.localDescription } });
  }
}

$("micBtn").addEventListener("click", () => {
  const track = localStream?.getAudioTracks()[0]; if (!track) return;
  track.enabled = !track.enabled;
  $("micBtn").classList.toggle("off", !track.enabled);
  $("micBtn").querySelector("small").textContent = track.enabled ? "Tắt mic" : "Bật mic";
});
$("cameraBtn").addEventListener("click", () => {
  const track = localStream?.getVideoTracks()[0]; if (!track) return;
  track.enabled = !track.enabled;
  $("cameraBtn").classList.toggle("off", !track.enabled);
  $("cameraBtn").querySelector("small").textContent = track.enabled ? "Tắt camera" : "Bật camera";
});
$("hangupBtn").addEventListener("click", endCall);

function endCall() {
  if (socket) { socket.emit("leave-room"); socket.disconnect(); socket = null; }
  if (pc) { pc.close(); pc = null; }
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  $("localVideo").srcObject = null; $("remoteVideo").srcObject = null;
  $("localPlaceholder").classList.remove("hidden"); $("remotePlaceholder").classList.remove("hidden");
  $("micBtn").classList.remove("off"); $("cameraBtn").classList.remove("off");
  $("micBtn").querySelector("small").textContent = "Tắt mic";
  $("cameraBtn").querySelector("small").textContent = "Tắt camera";
  showHome(); setStatus("Đã kết thúc");
}

