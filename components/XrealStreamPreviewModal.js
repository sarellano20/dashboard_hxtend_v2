import * as React from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Fade,
  Stack,
  Typography,
} from "@mui/material";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import VideocamRoundedIcon from "@mui/icons-material/VideocamRounded";
import SensorsRoundedIcon from "@mui/icons-material/SensorsRounded";
import FullscreenRoundedIcon from "@mui/icons-material/FullscreenRounded";
import FullscreenExitRoundedIcon from "@mui/icons-material/FullscreenExitRounded";

const HEALTH_URL = "/api/xreal-web/health";
const OFFER_URL = "/api/xreal-web/offer";
const SESSION_URL = "/api/xreal-web/session";

function makeSessionId() {
  return `xreal_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function XrealStreamPreviewModal({ open, onClose, userId }) {
  const videoRef = React.useRef(null);
  const containerRef = React.useRef(null);
  const pcRef = React.useRef(null);
  const retryTimerRef = React.useRef(null);
  const mountedRef = React.useRef(false);
  const localSessionIdRef = React.useRef(makeSessionId());

  const [serverStatus, setServerStatus] = React.useState("checking");
  const [streamStatus, setStreamStatus] = React.useState("loading");
  const [statusText, setStatusText] = React.useState("Preparing stream...");
  const [connectionState, setConnectionState] = React.useState("idle");
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  const clearRetry = React.useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const cleanupPeer = React.useCallback(() => {
    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.close();
      } catch {}
      pcRef.current = null;
    }

    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {}
      try {
        videoRef.current.srcObject = null;
      } catch {}
    }
  }, []);

  const publishSessionState = React.useCallback(
    async (isOpen) => {
      if (!userId) return;

      try {
        await fetch(SESSION_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            userId,
            isOpen,
            sessionId: localSessionIdRef.current,
          }),
        });
      } catch (error) {
        console.error("publishSessionState error:", error);
      }
    },
    [userId]
  );

  const fetchSessionState = React.useCallback(async () => {
    if (!userId) return null;

    try {
      const res = await fetch(
        `${SESSION_URL}?userId=${encodeURIComponent(userId)}`,
        { cache: "no-store" }
      );

      const data = await res.json();
      if (!res.ok || !data?.ok) return null;

      return data.session;
    } catch (error) {
      console.error("fetchSessionState error:", error);
      return null;
    }
  }, [userId]);

  const checkServer = React.useCallback(async () => {
    try {
      const res = await fetch(HEALTH_URL, { cache: "no-store" });
      const data = await res.json();
      const ok = Boolean(data?.ok);
      setServerStatus(ok ? "online" : "offline");
      return ok;
    } catch (error) {
      console.error("Server health error:", error);
      setServerStatus("offline");
      return false;
    }
  }, []);

  const scheduleReconnect = React.useCallback(
    (delay = 1800) => {
      if (!mountedRef.current) return;
      clearRetry();

      retryTimerRef.current = setTimeout(() => {
        setRefreshTick(Date.now());
      }, delay);
    },
    [clearRetry]
  );

  const startWebRTC = React.useCallback(async () => {
    clearRetry();
    cleanupPeer();

    setStreamStatus("loading");
    setStatusText("Detecting incoming XREAL stream...");
    setConnectionState("connecting");

    const serverOk = await checkServer();
    if (!serverOk) {
      setStreamStatus("loading");
      setStatusText("Waiting for server connection...");
      scheduleReconnect(2500);
      return;
    }

    try {
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: ["stun:stun.l.google.com:19302"] }],
      });

      pcRef.current = pc;

      pc.ontrack = async (event) => {
        if (!mountedRef.current) return;

        let stream = null;
        if (event.streams && event.streams[0]) {
          stream = event.streams[0];
        } else {
          stream = new MediaStream([event.track]);
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch (err) {
            console.error("Video play error:", err);
          }
        }

        setStreamStatus("live");
        setStatusText("Live POV stream");
      };

      pc.onconnectionstatechange = () => {
        if (!mountedRef.current || !pcRef.current) return;

        const state = pc.connectionState;
        setConnectionState(state);

        if (state === "connecting") {
          setStreamStatus("loading");
          setStatusText("Connecting to live stream...");
        }

        if (state === "connected") {
          setStatusText("Live POV stream");
        }

        if (
          state === "failed" ||
          state === "disconnected" ||
          state === "closed"
        ) {
          setStreamStatus("loading");
          setStatusText("Stream interrupted. Reconnecting...");
          cleanupPeer();
          scheduleReconnect(1600);
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (!mountedRef.current || !pcRef.current) return;

        const state = pc.iceConnectionState;
        if (
          state === "failed" ||
          state === "disconnected" ||
          state === "closed"
        ) {
          setStreamStatus("loading");
          setStatusText("Signal lost. Waiting for stream...");
          cleanupPeer();
          scheduleReconnect(1600);
        }
      };

      const offer = await pc.createOffer({
        offerToReceiveVideo: true,
        offerToReceiveAudio: false,
      });

      await pc.setLocalDescription(offer);

      const response = await fetch(OFFER_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sdp: pc.localDescription.sdp,
          type: pc.localDescription.type,
        }),
      });

      const answer = await response.json();

      if (!response.ok) {
        throw new Error(answer?.error || "Unable to start WebRTC stream");
      }

      await pc.setRemoteDescription(answer);
    } catch (error) {
      console.error("WebRTC modal error:", error);
      setStreamStatus("loading");
      setStatusText("Waiting for XREAL POV stream...");
      cleanupPeer();
      scheduleReconnect(2200);
    }
  }, [checkServer, cleanupPeer, clearRetry, scheduleReconnect]);

  const manualRefresh = React.useCallback(() => {
    setStatusText("Refreshing stream...");
    setRefreshTick(Date.now());
  }, []);

  const enterFullscreen = React.useCallback(async () => {
    const target = containerRef.current;
    if (!target) return;

    try {
      if (target.requestFullscreen) {
        await target.requestFullscreen();
      } else if (target.webkitRequestFullscreen) {
        target.webkitRequestFullscreen();
      } else if (videoRef.current?.webkitEnterFullscreen) {
        videoRef.current.webkitEnterFullscreen();
      }
    } catch (error) {
      console.error("Enter fullscreen error:", error);
    }
  }, []);

  const exitFullscreen = React.useCallback(async () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    } catch (error) {
      console.error("Exit fullscreen error:", error);
    }
  }, []);

  React.useEffect(() => {
    const handleFullscreenChange = () => {
      const active =
        !!document.fullscreenElement || !!document.webkitFullscreenElement;
      setIsFullscreen(active);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, []);

  React.useEffect(() => {
    if (!open) return;

    mountedRef.current = true;
    publishSessionState(true);
    startWebRTC();

    return () => {
      mountedRef.current = false;
      clearRetry();
      cleanupPeer();
      setConnectionState("idle");
      setStreamStatus("loading");
      setStatusText("Preparing stream...");
      publishSessionState(false);
    };
  }, [open, refreshTick, startWebRTC, clearRetry, cleanupPeer, publishSessionState]);

  React.useEffect(() => {
    if (!userId) return;

    const interval = setInterval(async () => {
      const session = await fetchSessionState();
      if (!session) return;

      if (session.isOpen && !open) {
        // esto lo manejará el dashboard abriendo la modal
      }

      if (!session.isOpen && open) {
        setStreamStatus("loading");
        setStatusText("Waiting for XREAL POV stream...");
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [userId, open, fetchSessionState]);

  const showLoader = serverStatus !== "online" || streamStatus !== "live";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="lg"
      PaperProps={{
        sx: {
          borderRadius: 4,
          background:
            "linear-gradient(180deg, rgba(11,18,32,1) 0%, rgba(2,6,23,1) 100%)",
          color: "#ffffff",
          border: "1px solid rgba(148,163,184,0.14)",
          overflow: "hidden",
        },
      }}
    >
      <DialogTitle sx={{ pb: 1.2 }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          alignItems={{ xs: "flex-start", sm: "center" }}
          justifyContent="space-between"
          spacing={1.5}
        >
          <Stack direction="row" spacing={1.2} alignItems="center">
            <Box
              sx={{
                width: 42,
                height: 42,
                borderRadius: 2.5,
                background: "rgba(37,99,235,0.16)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <VideocamRoundedIcon sx={{ color: "#60a5fa" }} />
            </Box>

            <Box>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                XREAL POV Stream
              </Typography>
              <Typography variant="body2" sx={{ color: "#94a3b8" }}>
                Live first-person preview from the connected glasses
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={1} flexWrap="wrap">
            <Chip
              label={
                serverStatus === "online"
                  ? "Server Connected"
                  : serverStatus === "offline"
                  ? "Server Offline"
                  : "Checking server..."
              }
              color={serverStatus === "online" ? "success" : "default"}
              sx={{ fontWeight: 700 }}
            />
            <Chip
              label={
                streamStatus === "live"
                  ? "Stream Live"
                  : connectionState === "connecting"
                  ? "Connecting..."
                  : "Waiting Stream"
              }
              sx={{
                fontWeight: 700,
                background:
                  streamStatus === "live"
                    ? "rgba(34,197,94,0.14)"
                    : "rgba(148,163,184,0.14)",
                color: streamStatus === "live" ? "#4ade80" : "#cbd5e1",
              }}
            />
          </Stack>
        </Stack>
      </DialogTitle>

      <DialogContent>
        <Stack spacing={2.5}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            justifyContent="space-between"
            spacing={1.5}
          >
            <Stack direction="row" spacing={1.2} flexWrap="wrap">
              <Button
                variant="contained"
                startIcon={<RefreshRoundedIcon />}
                onClick={manualRefresh}
                sx={{
                  minWidth: 170,
                  borderRadius: 3,
                  textTransform: "none",
                  fontWeight: 700,
                  background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                }}
              >
                Refresh Stream
              </Button>

              {!isFullscreen ? (
                <Button
                  variant="outlined"
                  startIcon={<FullscreenRoundedIcon />}
                  onClick={enterFullscreen}
                  sx={{
                    minWidth: 170,
                    borderRadius: 3,
                    textTransform: "none",
                    fontWeight: 700,
                    color: "#fff",
                    borderColor: "#475569",
                  }}
                >
                  Fullscreen
                </Button>
              ) : (
                <Button
                  variant="outlined"
                  startIcon={<FullscreenExitRoundedIcon />}
                  onClick={exitFullscreen}
                  sx={{
                    minWidth: 170,
                    borderRadius: 3,
                    textTransform: "none",
                    fontWeight: 700,
                    color: "#fff",
                    borderColor: "#475569",
                  }}
                >
                  Exit Fullscreen
                </Button>
              )}
            </Stack>
          </Stack>

          <Box
            ref={containerRef}
            sx={{
              width: "100%",
              minHeight: 460,
              height: isFullscreen ? "100vh" : "auto",
              borderRadius: isFullscreen ? 0 : 4,
              overflow: "hidden",
              background: "#000",
              border: isFullscreen ? "none" : "1px solid rgba(148,163,184,0.14)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
            }}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                background: "#000",
                display: "block",
              }}
            />

            <Fade in={showLoader} unmountOnExit>
              <Box
                sx={{
                  position: "absolute",
                  inset: 0,
                  background:
                    "radial-gradient(circle at center, rgba(15,23,42,0.65) 0%, rgba(2,6,23,0.92) 100%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 3,
                }}
              >
                <Stack spacing={2} alignItems="center" sx={{ px: 3 }}>
                  <Box
                    sx={{
                      width: 96,
                      height: 96,
                      borderRadius: "50%",
                      background:
                        "radial-gradient(circle, rgba(37,99,235,0.24) 0%, rgba(37,99,235,0.10) 60%, rgba(37,99,235,0.03) 100%)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      border: "1px solid rgba(96,165,250,0.18)",
                      position: "relative",
                    }}
                  >
                    <CircularProgress
                      size={70}
                      thickness={3.2}
                      sx={{
                        color: "#60a5fa",
                        position: "absolute",
                      }}
                    />
                    <SensorsRoundedIcon sx={{ color: "#93c5fd", fontSize: 34 }} />
                  </Box>

                  <Typography variant="h6" fontWeight={800}>
                    {serverStatus !== "online"
                      ? "Waiting for server"
                      : "Detecting POV stream..."}
                  </Typography>

                  <Typography
                    variant="body2"
                    sx={{
                      color: "#94a3b8",
                      textAlign: "center",
                      maxWidth: 440,
                      lineHeight: 1.7,
                    }}
                  >
                    {serverStatus !== "online"
                      ? "Start the Python WebRTC bridge so the XREAL live preview can connect."
                      : statusText}
                  </Typography>
                </Stack>
              </Box>
            </Fade>
          </Box>

          <Stack direction="row" justifyContent="flex-end">
            <Button
              onClick={onClose}
              variant="outlined"
              sx={{
                borderRadius: 3,
                textTransform: "none",
                color: "#fff",
                borderColor: "#475569",
              }}
            >
              Close
            </Button>
          </Stack>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}