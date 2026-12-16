
const $ = (id) => document.getElementById(id);

let socket = null;
let pc = null;
let localStream = null;
let roomId = null;
let isInitiator = false;
let pendingCandidates = [];

function toast(message) {
  const el = $("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3000);
}

function setStatus(message) {
  const el = $("callStatus");
  if (el) el.textContent = message;
}

function showCall() {
  $("home")?.classList.add("hidden");
  $("call")?.classList.remove("hidden");
}

function showHome() {
  $("call")?.classList.add("hidden");
  $("home")?.classList.remove("hidden");
}

async function createRoom() {
  const button = $("createBtn");
  if (button) button.disabled = true;

  try {
    const response = await fetch("/api/room", { cache: "no-store" });
    if (!response.ok) throw new Error(`Server error: ${response.status}`);

    const data = await response.json();
    if (!data.roomId) throw new Error("Máy chủ không trả về mã phòng.");

    roomId = data.roomId;
    const link = `${location.origin}/?room=${encodeURIComponent(roomId)}`;

    $("inviteLink").value = link;
    $("shareArea").classList.remove("hidden");
    $("enterBtn").onclick = () => startCall(roomId);

    toast("Đã tạo phòng. Hãy sao chép link gửi cho người kia.");
  } catch (error) {
    console.error("Create room failed:", error);
    toast("Không tạo được phòng. Hãy tải lại trang và thử lại.");
  } finally {
    if (button) button.disabled = false;
  }
}

async function copyInviteLink() {
  const input = $("inviteLink");
  if (!input || !input.value) {
    toast("Bạn cần tạo cuộc gọi trước.");
    return;
  }

  try {
    await navigator.clipboard.writeText(input.value);
    toast("Đã sao chép đường link.");
  } catch (error) {
    input.select();
    const copied = document.execCommand("copy");
    toast(copied ? "Đã sao chép đường link." : "Không sao chép được. Hãy chọn và copy link.");
  }
}

async function startCall(id) {
  if (!id) {
    toast("Không tìm thấy mã phòng.");
    return;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast("Camera cần HTTPS. Hãy mở website bằng địa chỉ HTTPS.");
    return;
  }

  roomId = id;
  showCall();
  setStatus("Đang xin quyền camera và micro…");

  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: { facingMode: "user" }
    });

    $("localVideo").srcObject = localStream;
    $("localPlaceholder").classList.add("hidden");
    connectSocket();
  } catch (error) {
    console.error("Camera/micro error:", error);
    setStatus("Chưa bật được camera/micro");
    toast(
      error.name === "NotAllowedError"
        ? "Bạn cần cho phép trình duyệt sử dụng camera và micro."
        : "Không truy cập được camera hoặc micro. Hãy kiểm tra thiết bị."
    );
  }
}

function connectSocket() {
  if (typeof io !== "function") {
    toast("Không tải được thư viện kết nối. Hãy tải lại trang.");
    setStatus("Thiếu thư viện kết nối");
    return;
  }

  socket = io();

  socket.on("connect", () => {
    socket.emit("join-room", { roomId }, async (result) => {
      if (!result || !result.ok) {
        const message = result?.error || "Không thể vào phòng.";
        setStatus(message);
        toast(message);
        return;
      }

      isInitiator = result.initiator;
      setStatus(isInitiator ? "Đang chờ người kia tham gia…" : "Đang kết nối…");

      if (!isInitiator) await makePeerConnection(false);
    });
  });

  socket.on("connect_error", (error) => {
    console.error("Socket connection error:", error);
    setStatus("Không kết nối được máy chủ.");
  });

  socket.on("peer-joined", async () => {
    setStatus("Người kia đã tham gia · Đang kết nối…");
    if (isInitiator) await makePeerConnection(true);
  });

  socket.on("signal", async (data) => {
    try {
      if (!pc) await makePeerConnection(false);

      if (data.description) {
        await pc.setRemoteDescription(data.description);

        for (const candidate of pendingCandidates) {
          await pc.addIceCandidate(candidate);
        }
        pendingCandidates = [];

        if (data.description.type === "offer") {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit("signal", {
            roomId,
            data: { description: pc.localDescription }
          });
        }
      } else if (data.candidate) {
        if (pc.remoteDescription) {
          await pc.addIceCandidate(data.candidate);
        } else {
          pendingCandidates.push(data.candidate);
        }
      }
    } catch (error) {
      console.error("Signaling error:", error);
      setStatus("Kết nối bị gián đoạn.");
    }
  });

  socket.on("peer-left", () => {
    $("remoteVideo").srcObject = null;
    $("remotePlaceholder").classList.remove("hidden");
    setStatus("Người kia đã rời cuộc gọi.");

    if (pc) {
      pc.close();
      pc = null;
    }
  });

  socket.on("disconnect", () => {
    setStatus("Mất kết nối với máy chủ.");
  });
}

async function makePeerConnection(offerer) {
  if (pc) return;

  pc = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
    ]
  });

  localStream.getTracks().forEach((track) => {
    pc.addTrack(track, localStream);
  });

  pc.ontrack = (event) => {
    $("remoteVideo").srcObject = event.streams[0];
    $("remotePlaceholder").classList.add("hidden");
    setStatus("Đang gọi · Đã nhận hình ảnh và âm thanh");
  };

  pc.onicecandidate = (event) => {
    if (event.candidate && socket) {
      socket.emit("signal", {
        roomId,
        data: { candidate: event.candidate }
      });
    }
  };

  pc.onconnectionstatechange = () => {
    if (!pc) return;
    if (pc.connectionState === "connected") {
      setStatus("Đang gọi · Đã kết nối");
    } else if (pc.connectionState === "failed") {
      setStatus("Không thể kết nối. Có thể cần cấu hình TURN.");
    }
  };

  if (offerer) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit("signal", {
      roomId,
      data: { description: pc.localDescription }
    });
  }
}

function toggleMic() {
  const track = localStream?.getAudioTracks()[0];
  if (!track) return;

  track.enabled = !track.enabled;
  $("micBtn").classList.toggle("off", !track.enabled);
  $("micBtn").querySelector("small").textContent =
    track.enabled ? "Tắt mic" : "Bật mic";
}

function toggleCamera() {
  const track = localStream?.getVideoTracks()[0];
  if (!track) return;

  track.enabled = !track.enabled;
  $("cameraBtn").classList.toggle("off", !track.enabled);
  $("cameraBtn").querySelector("small").textContent =
    track.enabled ? "Tắt camera" : "Bật camera";
}

function endCall() {
  if (socket) {
    socket.emit("leave-room");
    socket.disconnect();
    socket = null;
  }

  if (pc) {
    pc.close();
    pc = null;
  }

  if (localStream) {
    localStream.getTracks().forEach((track) => track.stop());
    localStream = null;
  }

  $("localVideo").srcObject = null;
  $("remoteVideo").srcObject = null;
  $("localPlaceholder").classList.remove("hidden");
  $("remotePlaceholder").classList.remove("hidden");
  $("micBtn").classList.remove("off");
  $("cameraBtn").classList.remove("off");
  $("micBtn").querySelector("small").textContent = "Tắt mic";
  $("cameraBtn").querySelector("small").textContent = "Tắt camera";

  pendingCandidates = [];
  showHome();
  setStatus("Đã kết thúc");
}

document.addEventListener("DOMContentLoaded", () => {
  const initialRoom = new URLSearchParams(location.search).get("room");
  const createButton = $("createBtn");

  if (initialRoom) {
    roomId = initialRoom;
    createButton.textContent = "THAM GIA CUỘC GỌI";
    createButton.addEventListener("click", () => startCall(roomId));
  } else {
    createButton.addEventListener("click", createRoom);
  }

  $("copyBtn").addEventListener("click", copyInviteLink);
  $("micBtn").addEventListener("click", toggleMic);
  $("cameraBtn").addEventListener("click", toggleCamera);
  $("hangupBtn").addEventListener("click", endCall);
});
