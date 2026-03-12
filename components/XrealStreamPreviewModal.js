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
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";

const HEALTH_URL = "/api/xreal-web/health";
const OFFER_URL = "/api/xreal-web/offer";

export default function XrealStreamPreviewModal({ open, onClose }) {
  const videoRef = React.useRef(null);
  const containerRef = React.useRef(null);
  const pcRef = React.useRef(null);
  const retryTimerRef = React.useRef(null);
  const mountedRef = React.useRef(false);

  const [serverStatus, setServerStatus] = React.useState("checking");
  const [streamStatus, setStreamStatus] = React.useState("loading");
  const [statusText, setStatusText] = React.useState("Preparing stream...");
  const [connectionState, setConnectionState] = React.useState("idle");
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [needsUserStart, setNeedsUserStart] = React.useState(false);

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

  const ensureVideoPlayback = React.useCallback(async () => {
    if (!videoRef.current) return;

    try {
      await videoRef.current.play();
      setNeedsUserStart(false);
    } catch (error) {
      console.error("Autoplay blocked:", error);
      setNeedsUserStart(true);
      setStatusText("Tap Start Stream to begin playback");
    }
  }, []);

  const handleManualStart = React.useCallback(async () => {
    if (!videoRef.current) return;

    try {
      await videoRef.current.play();
      setNeedsUserStart(false);
      setStreamStatus("live");
      setStatusText("Live POV stream");
    } catch (error) {
      console.error("Manual play failed:", error);
    }
  }, []);

  const startWebRTC = React.useCallback(async () => {
    clearRetry();
    cleanupPeer();
    setNeedsUserStart(false);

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

      pc.addTransceiver("video", { direction: "recvonly" });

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
          await ensureVideoPlayback();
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
          setStatusText(needsUserStart ? "Tap Start Stream" : "Live POV stream");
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

      const offer = await pc.createOffer();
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
  }, [
    checkServer,
    cleanupPeer,
    clearRetry,
    scheduleReconnect,
    ensureVideoPlayback,
    needsUserStart,
  ]);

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
      } else if (target.msRequestFullscreen) {
        target.msRequestFullscreen();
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
      } else if (
        document.webkitFullscreenElement &&
        document.webkitExitFullscreen
      ) {
        document.webkitExitFullscreen();
      } else if (document.msFullscreenElement && document.msExitFullscreen) {
        document.msExitFullscreen();
      }
    } catch (error) {
      console.error("Exit fullscreen error:", error);
    }
  }, []);

  React.useEffect(() => {
    const handleFullscreenChange = () => {
      const active =
        !!document.fullscreenElement ||
        !!document.webkitFullscreenElement ||
        !!document.msFullscreenElement;

      setIsFullscreen(active);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    document.addEventListener("msfullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener(
        "webkitfullscreenchange",
        handleFullscreenChange
      );
      document.removeEventListener(
        "msfullscreenchange",
        handleFullscreenChange
      );
    };
  }, []);

  React.useEffect(() => {
    if (!open) return;

    mountedRef.current = true;
    startWebRTC();

    return () => {
      mountedRef.current = false;
      clearRetry();
      cleanupPeer();
      setConnectionState("idle");
      setStreamStatus("loading");
      setStatusText("Preparing stream...");
      setNeedsUserStart(false);
    };
  }, [open, refreshTick, startWebRTC, clearRetry, cleanupPeer]);

  React.useEffect(() => {
    if (!open) return;

    const interval = setInterval(async () => {
      const ok = await checkServer();

      if (!ok) {
        setStreamStatus("loading");
        setStatusText("Waiting for server connection...");
      }
    }, 4000);

    return () => clearInterval(interval);
  }, [open, checkServer]);

  const showLoader = serverStatus !== "online" || streamStatus !== "live";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="lg"
      PaperProps={{
        sx: {
          width: { xs: "calc(100vw - 20px)", sm: "100%" },
          maxWidth: { xs: "100%", sm: "lg" },
          m: { xs: 1.25, sm: 2 },
          borderRadius: { xs: 5, sm: 4 },
          background:
            "linear-gradient(180deg, rgba(11,18,32,1) 0%, rgba(2,6,23,1) 100%)",
          color: "#ffffff",
          border: "1px solid rgba(148,163,184,0.14)",
          overflow: "hidden",
        },
      }}
    >
      <DialogTitle sx={{ pb: 1.2, px: { xs: 2, sm: 3 } }}>
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1.2} alignItems="center">
            <Box
              sx={{
                width: { xs: 44, sm: 42 },
                height: { xs: 44, sm: 42 },
                borderRadius: 2.5,
                background: "rgba(37,99,235,0.16)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <VideocamRoundedIcon sx={{ color: "#60a5fa" }} />
            </Box>

            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 800,
                  fontSize: { xs: "1.9rem", sm: "1.25rem" },
                  lineHeight: 1.1,
                }}
              >
                XREAL POV Stream
              </Typography>
              <Typography
                variant="body2"
                sx={{
                  color: "#94a3b8",
                  fontSize: { xs: "1.05rem", sm: "0.95rem" },
                }}
              >
                Live first-person preview from the connected glasses
              </Typography>
            </Box>
          </Stack>

          <Stack
            direction="row"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
          >
            <Chip
              label={
                serverStatus === "online"
                  ? "Server Connected"
                  : serverStatus === "offline"
                  ? "Server Offline"
                  : "Checking server..."
              }
              color={serverStatus === "online" ? "success" : "default"}
              sx={{ fontWeight: 700, fontSize: { xs: "0.95rem", sm: "0.8rem" } }}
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
                fontSize: { xs: "0.95rem", sm: "0.8rem" },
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

      <DialogContent sx={{ px: { xs: 2, sm: 3 }, pb: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            justifyContent="space-between"
            spacing={1.2}
          >
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.2}
              useFlexGap
            >
              <Button
                fullWidth={false}
                variant="contained"
                startIcon={<RefreshRoundedIcon />}
                onClick={manualRefresh}
                sx={{
                  minWidth: { xs: "100%", sm: 170 },
                  borderRadius: 3,
                  textTransform: "none",
                  fontWeight: 700,
                  py: { xs: 1.2, sm: 1 },
                  fontSize: { xs: "1rem", sm: "0.95rem" },
                  background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                  boxShadow: "0 12px 30px rgba(37,99,235,0.28)",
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
                    minWidth: { xs: "100%", sm: 170 },
                    borderRadius: 3,
                    textTransform: "none",
                    fontWeight: 700,
                    py: { xs: 1.2, sm: 1 },
                    fontSize: { xs: "1rem", sm: "0.95rem" },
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
                    minWidth: { xs: "100%", sm: 170 },
                    borderRadius: 3,
                    textTransform: "none",
                    fontWeight: 700,
                    py: { xs: 1.2, sm: 1 },
                    fontSize: { xs: "1rem", sm: "0.95rem" },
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
              minHeight: { xs: 360, sm: 460 },
              height: isFullscreen ? "100vh" : "auto",
              borderRadius: isFullscreen ? 0 : 4,
              overflow: "hidden",
              background: "#000",
              border: isFullscreen
                ? "none"
                : "1px solid rgba(148,163,184,0.14)",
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
              controls={false}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                background: "#000",
                display: "block",
              }}
            />

            {needsUserStart && streamStatus === "live" ? (
              <Box
                sx={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "rgba(2,6,23,0.45)",
                  zIndex: 4,
                }}
              >
                <Button
                  variant="contained"
                  startIcon={<PlayArrowRoundedIcon />}
                  onClick={handleManualStart}
                  sx={{
                    borderRadius: 999,
                    px: 3,
                    py: 1.4,
                    textTransform: "none",
                    fontWeight: 800,
                    fontSize: { xs: "1rem", sm: "0.95rem" },
                    background:
                      "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                    boxShadow: "0 16px 36px rgba(37,99,235,0.32)",
                  }}
                >
                  Start Stream
                </Button>
              </Box>
            ) : null}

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
                      width: { xs: 92, sm: 96 },
                      height: { xs: 92, sm: 96 },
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

                  <Typography
                    variant="h6"
                    fontWeight={800}
                    sx={{
                      fontSize: { xs: "1.8rem", sm: "1.25rem" },
                      textAlign: "center",
                    }}
                  >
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
                      fontSize: { xs: "1rem", sm: "0.95rem" },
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
                minWidth: { xs: 120, sm: 110 },
                borderRadius: 999,
                textTransform: "none",
                fontWeight: 700,
                py: { xs: 1.1, sm: 0.9 },
                fontSize: { xs: "1rem", sm: "0.95rem" },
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