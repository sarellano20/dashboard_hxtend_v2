import * as React from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Fade,
  IconButton,
  Stack,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import VideocamRoundedIcon from "@mui/icons-material/VideocamRounded";
import SensorsRoundedIcon from "@mui/icons-material/SensorsRounded";
import FullscreenRoundedIcon from "@mui/icons-material/FullscreenRounded";
import FullscreenExitRoundedIcon from "@mui/icons-material/FullscreenExitRounded";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import OpenInFullRoundedIcon from "@mui/icons-material/OpenInFullRounded";
import CloseFullscreenRoundedIcon from "@mui/icons-material/CloseFullscreenRounded";
import DashboardCustomizeRoundedIcon from "@mui/icons-material/DashboardCustomizeRounded";

const HEALTH_URL = "/api/xreal-web/health";
const OFFER_URL = "/api/xreal-web/offer";
const SCENE_CONTROL_URL = "/api/hxtend/scene-control";

export default function XrealStreamPreviewModal({ open, onClose }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));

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
  const [isBrowserFullscreen, setIsBrowserFullscreen] = React.useState(false);
  const [isInternalFullscreen, setIsInternalFullscreen] = React.useState(false);
  const [needsUserStart, setNeedsUserStart] = React.useState(false);
  const [viewerCount, setViewerCount] = React.useState(0);

  const [sceneActionLoading, setSceneActionLoading] = React.useState("");
  const [sceneActionMessage, setSceneActionMessage] = React.useState("");
  const [sceneActionError, setSceneActionError] = React.useState("");

  const isFullscreen = isBrowserFullscreen || isInternalFullscreen;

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
      setViewerCount(Number(data?.peer_connections || 0));

      return ok;
    } catch (error) {
      console.error("Server health error:", error);
      setServerStatus("offline");
      setViewerCount(0);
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
  ]);

  const sendSceneAction = React.useCallback(async (action, target) => {
    setSceneActionLoading(`${action}:${target}`);
    setSceneActionError("");
    setSceneActionMessage("");

    try {
      const res = await fetch(SCENE_CONTROL_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action, target }),
      });

      const data = await res.json();

      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Failed to send scene action");
      }

      const niceLabelMap = {
        "scale_grow:monitor-1": "Grow Monitor 1 sent to Unity",
        "scale_shrink:monitor-1": "Shrink Monitor 1 sent to Unity",
        "scale_grow:monitor-2": "Grow Monitor 2 sent to Unity",
        "scale_shrink:monitor-2": "Shrink Monitor 2 sent to Unity",
        "layout_1:layout": "Layout 1 sent to Unity",
        "layout_2:layout": "Layout 2 sent to Unity",
      };

      const key = `${action}:${target}`;
      setSceneActionMessage(niceLabelMap[key] || "Action sent to Unity");

      setTimeout(() => {
        setSceneActionMessage("");
      }, 1800);
    } catch (error) {
      console.error("sendSceneAction error:", error);
      setSceneActionError(error.message || "Unable to send action");
    } finally {
      setSceneActionLoading("");
    }
  }, []);

  const manualRefresh = React.useCallback(() => {
    setStatusText("Refreshing stream...");
    setRefreshTick(Date.now());
  }, []);

  const enterFullscreen = React.useCallback(async () => {
    const target = containerRef.current;
    if (!target) return;

    try {
      if (!isMobile && target.requestFullscreen) {
        await target.requestFullscreen();
        return;
      }

      if (!isMobile && target.webkitRequestFullscreen) {
        target.webkitRequestFullscreen();
        return;
      }

      if (!isMobile && target.msRequestFullscreen) {
        target.msRequestFullscreen();
        return;
      }

      if (videoRef.current?.webkitEnterFullscreen && !isMobile) {
        videoRef.current.webkitEnterFullscreen();
        return;
      }

      setIsInternalFullscreen(true);
    } catch (error) {
      console.error("Enter fullscreen error:", error);
      setIsInternalFullscreen(true);
    }
  }, [isMobile]);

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
    } finally {
      setIsInternalFullscreen(false);
    }
  }, []);

  React.useEffect(() => {
    const handleFullscreenChange = () => {
      const active =
        !!document.fullscreenElement ||
        !!document.webkitFullscreenElement ||
        !!document.msFullscreenElement;

      setIsBrowserFullscreen(active);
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
      setIsInternalFullscreen(false);
      setSceneActionLoading("");
      setSceneActionMessage("");
      setSceneActionError("");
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
    }, 3000);

    return () => clearInterval(interval);
  }, [open, checkServer]);

  const showLoader = serverStatus !== "online" || streamStatus !== "live";

  const isActionBusy = (action, target) =>
    sceneActionLoading === `${action}:${target}`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={isInternalFullscreen}
      fullWidth
      maxWidth="md"
      PaperProps={{
        sx: {
          width: isInternalFullscreen
            ? "100%"
            : { xs: "calc(100vw - 20px)", sm: "100%" },
          maxWidth: isInternalFullscreen
            ? "100%"
            : { xs: "100%", sm: 920 },
          m: isInternalFullscreen ? 0 : { xs: 1.25, sm: 2 },
          borderRadius: isInternalFullscreen ? 0 : { xs: 5, sm: 4 },
          background: "linear-gradient(180deg, #06122a 0%, #020817 100%)",
          color: "#ffffff",
          border: isInternalFullscreen
            ? "none"
            : "1px solid rgba(148,163,184,0.14)",
          overflow: "hidden",
          boxShadow: isInternalFullscreen
            ? "none"
            : "0 28px 80px rgba(2,6,23,0.45)",
        },
      }}
    >
      <DialogTitle
        sx={{
          px: { xs: 2, sm: 3 },
          pt: { xs: 2, sm: 2.5 },
          pb: { xs: 1.5, sm: 1.5 },
        }}
      >
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1.25} alignItems="flex-start">
            <Box
              sx={{
                width: { xs: 52, sm: 46 },
                height: { xs: 52, sm: 46 },
                borderRadius: 3,
                background: "rgba(37,99,235,0.18)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                boxShadow: "inset 0 0 0 1px rgba(96,165,250,0.12)",
              }}
            >
              <VideocamRoundedIcon sx={{ color: "#60a5fa", fontSize: 28 }} />
            </Box>

            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="flex-start"
                spacing={1}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography
                    sx={{
                      fontWeight: 900,
                      fontSize: { xs: "1.95rem", sm: "2rem" },
                      lineHeight: 1.02,
                      letterSpacing: "-0.03em",
                      wordBreak: "break-word",
                    }}
                  >
                    XREAL POV Stream
                  </Typography>

                  <Typography
                    sx={{
                      mt: 0.6,
                      color: "#94a3b8",
                      fontSize: { xs: "1rem", sm: "1rem" },
                      lineHeight: 1.45,
                      maxWidth: 580,
                    }}
                  >
                    Live first-person preview from the connected glasses
                  </Typography>
                </Box>

                <IconButton
                  onClick={onClose}
                  sx={{
                    color: "#cbd5e1",
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid rgba(148,163,184,0.18)",
                    flexShrink: 0,
                    "&:hover": {
                      background: "rgba(255,255,255,0.08)",
                    },
                  }}
                >
                  <CloseRoundedIcon />
                </IconButton>
              </Stack>
            </Box>
          </Stack>

          <Stack
            direction="row"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
            sx={{ pt: 0.4 }}
          >
            <Chip
              label={
                serverStatus === "online"
                  ? "Server Connected"
                  : serverStatus === "offline"
                  ? "Server Offline"
                  : "Checking server..."
              }
              sx={{
                height: { xs: 40, sm: 34 },
                borderRadius: 999,
                px: 1,
                fontWeight: 800,
                fontSize: { xs: "0.98rem", sm: "0.86rem" },
                color: "#ecfdf5",
                background:
                  serverStatus === "online"
                    ? "linear-gradient(135deg, rgba(34,197,94,0.92) 0%, rgba(22,163,74,0.92) 100%)"
                    : "rgba(71,85,105,0.55)",
              }}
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
                height: { xs: 40, sm: 34 },
                borderRadius: 999,
                px: 1,
                fontWeight: 800,
                fontSize: { xs: "0.98rem", sm: "0.86rem" },
                color: streamStatus === "live" ? "#86efac" : "#cbd5e1",
                background:
                  streamStatus === "live"
                    ? "rgba(16,185,129,0.16)"
                    : "rgba(71,85,105,0.30)",
                border:
                  streamStatus === "live"
                    ? "1px solid rgba(16,185,129,0.18)"
                    : "1px solid rgba(148,163,184,0.10)",
              }}
            />
            <Chip
              icon={
                <VisibilityRoundedIcon sx={{ color: "#93c5fd !important" }} />
              }
              label={`${viewerCount} viewer${viewerCount === 1 ? "" : "s"}`}
              sx={{
                height: { xs: 40, sm: 34 },
                borderRadius: 999,
                px: 1,
                fontWeight: 800,
                fontSize: { xs: "0.98rem", sm: "0.86rem" },
                color: "#dbeafe",
                background: "rgba(37,99,235,0.14)",
                border: "1px solid rgba(59,130,246,0.14)",
              }}
            />
          </Stack>
        </Stack>
      </DialogTitle>

      <DialogContent
        sx={{
          px: { xs: 2, sm: 3 },
          pb: { xs: 2, sm: 3 },
          pt: 1,
        }}
      >
        <Stack spacing={2}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.2}>
            <Button
              variant="contained"
              startIcon={<RefreshRoundedIcon />}
              onClick={manualRefresh}
              sx={{
                minHeight: { xs: 50, sm: 44 },
                borderRadius: 999,
                textTransform: "none",
                fontWeight: 800,
                fontSize: { xs: "1rem", sm: "0.95rem" },
                px: 2.2,
                background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                boxShadow: "0 14px 30px rgba(37,99,235,0.28)",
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
                  minHeight: { xs: 50, sm: 44 },
                  borderRadius: 999,
                  textTransform: "none",
                  fontWeight: 800,
                  fontSize: { xs: "1rem", sm: "0.95rem" },
                  px: 2.2,
                  color: "#fff",
                  borderColor: "rgba(148,163,184,0.28)",
                  background: "rgba(255,255,255,0.02)",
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
                  minHeight: { xs: 50, sm: 44 },
                  borderRadius: 999,
                  textTransform: "none",
                  fontWeight: 800,
                  fontSize: { xs: "1rem", sm: "0.95rem" },
                  px: 2.2,
                  color: "#fff",
                  borderColor: "rgba(148,163,184,0.28)",
                  background: "rgba(255,255,255,0.02)",
                }}
              >
                Exit Fullscreen
              </Button>
            )}
          </Stack>

          <Box
            ref={containerRef}
            sx={{
              width: "100%",
              minHeight: isFullscreen
                ? "calc(100vh - 210px)"
                : { xs: 360, sm: 500 },
              height: isFullscreen ? "calc(100vh - 210px)" : "auto",
              borderRadius: isFullscreen ? 0 : 5,
              overflow: "hidden",
              background:
                "linear-gradient(180deg, rgba(2,6,23,0.96) 0%, rgba(0,0,0,1) 100%)",
              border: isFullscreen
                ? "none"
                : "1px solid rgba(148,163,184,0.12)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
              boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.02)",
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
                  background: "rgba(2,6,23,0.40)",
                  backdropFilter: "blur(2px)",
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
                    py: 1.35,
                    textTransform: "none",
                    fontWeight: 900,
                    fontSize: { xs: "1rem", sm: "0.96rem" },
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
                    "radial-gradient(circle at center, rgba(15,23,42,0.68) 0%, rgba(2,6,23,0.96) 100%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 3,
                }}
              >
                <Stack spacing={2.2} alignItems="center" sx={{ px: 3 }}>
                  <Box
                    sx={{
                      width: { xs: 96, sm: 108 },
                      height: { xs: 96, sm: 108 },
                      borderRadius: "50%",
                      background:
                        "radial-gradient(circle, rgba(37,99,235,0.24) 0%, rgba(37,99,235,0.10) 60%, rgba(37,99,235,0.03) 100%)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      border: "1px solid rgba(96,165,250,0.18)",
                      position: "relative",
                      boxShadow: "0 0 0 10px rgba(37,99,235,0.04)",
                    }}
                  >
                    <CircularProgress
                      size={76}
                      thickness={3.2}
                      sx={{
                        color: "#60a5fa",
                        position: "absolute",
                      }}
                    />
                    <SensorsRoundedIcon sx={{ color: "#93c5fd", fontSize: 36 }} />
                  </Box>

                  <Typography
                    sx={{
                      fontWeight: 900,
                      fontSize: { xs: "1.6rem", sm: "1.35rem" },
                      textAlign: "center",
                      letterSpacing: "-0.02em",
                    }}
                  >
                    {serverStatus !== "online"
                      ? "Waiting for server"
                      : "Detecting POV stream..."}
                  </Typography>

                  <Typography
                    sx={{
                      color: "#94a3b8",
                      textAlign: "center",
                      maxWidth: 460,
                      lineHeight: 1.7,
                      fontSize: { xs: "1rem", sm: "0.96rem" },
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

          {!isFullscreen ? (
            <Box
              sx={{
                p: { xs: 1.5, sm: 2 },
                borderRadius: 4,
                border: "1px solid rgba(148,163,184,0.12)",
                background:
                  "linear-gradient(180deg, rgba(15,23,42,0.72) 0%, rgba(2,6,23,0.82) 100%)",
                boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.02)",
              }}
            >
              <Stack spacing={1.6}>
                <Stack
                  direction="row"
                  spacing={1.2}
                  alignItems="center"
                  flexWrap="wrap"
                  useFlexGap
                >
                  <Box
                    sx={{
                      width: 42,
                      height: 42,
                      borderRadius: 3,
                      background: "rgba(59,130,246,0.14)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      border: "1px solid rgba(96,165,250,0.14)",
                      flexShrink: 0,
                    }}
                  >
                    <DashboardCustomizeRoundedIcon
                      sx={{ color: "#93c5fd", fontSize: 22 }}
                    />
                  </Box>

                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography
                      sx={{
                        fontWeight: 900,
                        fontSize: { xs: "1.05rem", sm: "1rem" },
                        letterSpacing: "-0.02em",
                      }}
                    >
                      Unity Scene Controls
                    </Typography>
                    <Typography
                      sx={{
                        mt: 0.25,
                        color: "#94a3b8",
                        fontSize: { xs: "0.92rem", sm: "0.9rem" },
                        lineHeight: 1.55,
                      }}
                    >
                      Send live actions from this modal to the Unity scene while
                      viewing the stream.
                    </Typography>
                  </Box>
                </Stack>

                {sceneActionMessage ? (
                  <Alert
                    severity="success"
                    sx={{
                      borderRadius: 3,
                      background: "rgba(16,185,129,0.12)",
                      color: "#d1fae5",
                      border: "1px solid rgba(16,185,129,0.16)",
                      "& .MuiAlert-icon": {
                        color: "#34d399",
                      },
                    }}
                  >
                    {sceneActionMessage}
                  </Alert>
                ) : null}

                {sceneActionError ? (
                  <Alert
                    severity="error"
                    sx={{
                      borderRadius: 3,
                      background: "rgba(239,68,68,0.10)",
                      color: "#fecaca",
                      border: "1px solid rgba(239,68,68,0.14)",
                    }}
                  >
                    {sceneActionError}
                  </Alert>
                ) : null}

                <Stack spacing={1.2}>
                  <Typography
                    sx={{
                      fontWeight: 800,
                      fontSize: "0.88rem",
                      color: "#cbd5e1",
                      letterSpacing: "0.02em",
                      textTransform: "uppercase",
                    }}
                  >
                    Scale Controls
                  </Typography>

                  <Stack
                    direction={{ xs: "column", sm: "row" }}
                    spacing={1}
                    flexWrap="wrap"
                    useFlexGap
                  >
                    <Button
                      variant="contained"
                      startIcon={<OpenInFullRoundedIcon />}
                      disabled={!!sceneActionLoading}
                      onClick={() =>
                        sendSceneAction("scale_grow", "monitor-1")
                      }
                      sx={{
                        minHeight: 44,
                        borderRadius: 999,
                        textTransform: "none",
                        fontWeight: 800,
                        px: 2,
                        background:
                          "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                      }}
                    >
                      {isActionBusy("scale_grow", "monitor-1")
                        ? "Sending..."
                        : "Grow Monitor 1"}
                    </Button>

                    <Button
                      variant="outlined"
                      startIcon={<CloseFullscreenRoundedIcon />}
                      disabled={!!sceneActionLoading}
                      onClick={() =>
                        sendSceneAction("scale_shrink", "monitor-1")
                      }
                      sx={{
                        minHeight: 44,
                        borderRadius: 999,
                        textTransform: "none",
                        fontWeight: 800,
                        px: 2,
                        color: "#fff",
                        borderColor: "rgba(148,163,184,0.28)",
                        background: "rgba(255,255,255,0.02)",
                      }}
                    >
                      {isActionBusy("scale_shrink", "monitor-1")
                        ? "Sending..."
                        : "Shrink Monitor 1"}
                    </Button>

                    <Button
                      variant="contained"
                      startIcon={<OpenInFullRoundedIcon />}
                      disabled={!!sceneActionLoading}
                      onClick={() =>
                        sendSceneAction("scale_grow", "monitor-2")
                      }
                      sx={{
                        minHeight: 44,
                        borderRadius: 999,
                        textTransform: "none",
                        fontWeight: 800,
                        px: 2,
                        background:
                          "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                      }}
                    >
                      {isActionBusy("scale_grow", "monitor-2")
                        ? "Sending..."
                        : "Grow Monitor 2"}
                    </Button>

                    <Button
                      variant="outlined"
                      startIcon={<CloseFullscreenRoundedIcon />}
                      disabled={!!sceneActionLoading}
                      onClick={() =>
                        sendSceneAction("scale_shrink", "monitor-2")
                      }
                      sx={{
                        minHeight: 44,
                        borderRadius: 999,
                        textTransform: "none",
                        fontWeight: 800,
                        px: 2,
                        color: "#fff",
                        borderColor: "rgba(148,163,184,0.28)",
                        background: "rgba(255,255,255,0.02)",
                      }}
                    >
                      {isActionBusy("scale_shrink", "monitor-2")
                        ? "Sending..."
                        : "Shrink Monitor 2"}
                    </Button>
                  </Stack>
                </Stack>

                <Stack spacing={1.2}>
                  <Typography
                    sx={{
                      fontWeight: 800,
                      fontSize: "0.88rem",
                      color: "#cbd5e1",
                      letterSpacing: "0.02em",
                      textTransform: "uppercase",
                    }}
                  >
                    Layout Controls
                  </Typography>

                  <Stack
                    direction={{ xs: "column", sm: "row" }}
                    spacing={1}
                    flexWrap="wrap"
                    useFlexGap
                  >
                    <Button
                      variant="contained"
                      startIcon={<DashboardCustomizeRoundedIcon />}
                      disabled={!!sceneActionLoading}
                      onClick={() => sendSceneAction("layout_1", "layout")}
                      sx={{
                        minHeight: 44,
                        borderRadius: 999,
                        textTransform: "none",
                        fontWeight: 800,
                        px: 2.2,
                        background:
                          "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                      }}
                    >
                      {isActionBusy("layout_1", "layout")
                        ? "Sending..."
                        : "Layout 1"}
                    </Button>

                    <Button
                      variant="outlined"
                      startIcon={<DashboardCustomizeRoundedIcon />}
                      disabled={!!sceneActionLoading}
                      onClick={() => sendSceneAction("layout_2", "layout")}
                      sx={{
                        minHeight: 44,
                        borderRadius: 999,
                        textTransform: "none",
                        fontWeight: 800,
                        px: 2.2,
                        color: "#fff",
                        borderColor: "rgba(148,163,184,0.28)",
                        background: "rgba(255,255,255,0.02)",
                      }}
                    >
                      {isActionBusy("layout_2", "layout")
                        ? "Sending..."
                        : "Layout 2"}
                    </Button>
                  </Stack>
                </Stack>
              </Stack>
            </Box>
          ) : null}

          {!isFullscreen ? (
            <Stack direction="row" justifyContent="flex-end">
              <Button
                onClick={onClose}
                variant="outlined"
                sx={{
                  minWidth: { xs: 120, sm: 110 },
                  borderRadius: 999,
                  textTransform: "none",
                  fontWeight: 800,
                  py: { xs: 1.05, sm: 0.9 },
                  fontSize: { xs: "1rem", sm: "0.95rem" },
                  color: "#fff",
                  borderColor: "rgba(148,163,184,0.28)",
                  background: "rgba(255,255,255,0.02)",
                }}
              >
                Close
              </Button>
            </Stack>
          ) : null}
        </Stack>
      </DialogContent>
    </Dialog>
  );
}