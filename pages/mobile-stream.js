import * as React from "react";
import {
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  CircularProgress,
  Stack,
  Typography,
} from "@mui/material";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { OpenInFull, Tv, ArrowBack } from "@mui/icons-material";
import { useRouter } from "next/router";
import toast, { Toaster } from "react-hot-toast";

const STREAM_1_URL = "http://192.168.8.221:8001/feed";
const STREAM_2_URL = "http://192.168.8.221:8002/feed";

const theme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: "#2563eb" },
    background: {
      default: "#020617",
      paper: "rgba(15, 23, 42, 0.92)",
    },
  },
  shape: {
    borderRadius: 22,
  },
});

function StreamOptionCard({ title, subtitle, onClick }) {
  return (
    <Card
      sx={{
        width: "100%",
        borderRadius: "24px",
        background:
          "linear-gradient(180deg, rgba(15,23,42,0.96) 0%, rgba(2,6,23,0.98) 100%)",
        border: "1px solid rgba(59,130,246,0.18)",
        boxShadow: "0 20px 50px rgba(0,0,0,0.35)",
      }}
    >
      <CardActionArea onClick={onClick} sx={{ borderRadius: "24px" }}>
        <CardContent sx={{ p: 3 }}>
          <Stack spacing={1.4}>
            <Stack direction="row" alignItems="center" spacing={1.2}>
              <Box
                sx={{
                  width: 46,
                  height: 46,
                  borderRadius: "14px",
                  background:
                    "linear-gradient(135deg, rgba(37,99,235,0.22), rgba(14,165,233,0.16))",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Tv sx={{ color: "#93c5fd" }} />
              </Box>

              <Box>
                <Typography variant="h6" sx={{ color: "#fff" }}>
                  {title}
                </Typography>
                <Typography variant="body2" sx={{ color: "#94a3b8" }}>
                  {subtitle}
                </Typography>
              </Box>
            </Stack>

            <Chip
              label="Tap to open stream"
              sx={{
                alignSelf: "flex-start",
                background: "rgba(37,99,235,0.14)",
                color: "#93c5fd",
                fontWeight: 700,
              }}
            />
          </Stack>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

export default function MobileStreamPage() {
  const router = useRouter();

  const [selectedStream, setSelectedStream] = React.useState(null);
  const [streamReady, setStreamReady] = React.useState(false);
  const [registering, setRegistering] = React.useState(true);
  const [deviceId, setDeviceId] = React.useState(null);

  const registeredRef = React.useRef(false);
  const disconnectedRef = React.useRef(false);

  const feedUrl = React.useMemo(() => {
    if (selectedStream === 0) return STREAM_1_URL;
    if (selectedStream === 1) return STREAM_2_URL;
    return "";
  }, [selectedStream]);

  const registerDevice = React.useCallback(async () => {
    if (!router.isReady || registeredRef.current) return;
    registeredRef.current = true;

    try {
      const res = await fetch("/api/add-device");
      const json = await res.json();

      if (!res.ok) {
        throw new Error(`add-device failed: ${res.status}`);
      }

      const id = json?.data?.id || null;
      setDeviceId(id);

      console.log("device connected:", json);
    } catch (error) {
      console.log("Register device error:", error);
      toast.error("Could not register the connected device");
    } finally {
      setRegistering(false);
    }
  }, [router.isReady]);

  const disconnectCurrentDevice = React.useCallback(() => {
    if (!deviceId || disconnectedRef.current) return;
    disconnectedRef.current = true;

    const body = JSON.stringify({ id: deviceId });

    try {
      if (navigator.sendBeacon) {
        const blob = new Blob([body], { type: "application/json" });
        navigator.sendBeacon("/api/disconnect-device", blob);
      } else {
        fetch("/api/disconnect-device", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body,
          keepalive: true,
        }).catch(() => {});
      }
    } catch (error) {
      console.log("disconnect device error:", error);
    }
  }, [deviceId]);

  React.useEffect(() => {
    if (!router.isReady) return;
    registerDevice();
  }, [router.isReady, registerDevice]);

  React.useEffect(() => {
    const handlePageHide = () => disconnectCurrentDevice();
    const handleBeforeUnload = () => disconnectCurrentDevice();

    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      disconnectCurrentDevice();
    };
  }, [disconnectCurrentDevice]);

  const handleImageLoad = () => setStreamReady(true);
  const handleImageError = () => setStreamReady(false);

  const goFullscreen = async () => {
    const el = document.documentElement;
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch (e) {
      console.log("Fullscreen not available:", e);
    }
  };

  return (
    <ThemeProvider theme={theme}>
      <Toaster position="bottom-center" />

      <Box
        sx={{
          minHeight: "100vh",
          background:
            "radial-gradient(circle at top left, rgba(37,99,235,0.16), transparent 22%), radial-gradient(circle at bottom right, rgba(14,165,233,0.14), transparent 24%), linear-gradient(135deg, #020617 0%, #0f172a 45%, #020617 100%)",
          px: 2,
          py: 3,
        }}
      >
        <Box sx={{ maxWidth: 720, mx: "auto" }}>
          <Stack spacing={2.2}>
            <Card
              sx={{
                borderRadius: "28px",
                overflow: "hidden",
                background:
                  "linear-gradient(135deg, rgba(37,99,235,0.92) 0%, rgba(14,165,233,0.84) 55%, rgba(15,23,42,0.96) 100%)",
              }}
            >
              <CardContent sx={{ p: 3 }}>
                <Stack spacing={1.3}>
                  <Typography variant="h5" sx={{ color: "#fff" }}>
                    Mobile Stream Viewer
                  </Typography>

                  <Typography
                    variant="body1"
                    sx={{ color: "rgba(255,255,255,0.86)", lineHeight: 1.7 }}
                  >
                    Connected Device
                  </Typography>
                </Stack>
              </CardContent>
            </Card>

            {selectedStream === null ? (
              <Card
                sx={{
                  borderRadius: "28px",
                  background: "rgba(15,23,42,0.82)",
                }}
              >
                <CardContent sx={{ p: 3 }}>
                  <Stack spacing={2.2}>
                    <Box>
                      <Typography
                        variant="h6"
                        sx={{ color: "#fff", mb: 0.5, fontWeight: 800 }}
                      >
                        Select a stream
                      </Typography>
                      <Typography variant="body2" sx={{ color: "#94a3b8" }}>
                        Choose which monitor stream you want to view.
                      </Typography>
                    </Box>

                    <StreamOptionCard
                      title="Stream 1"
                      subtitle="Preview from http://192.168.8.221:8001/feed"
                      onClick={() => {
                        setSelectedStream(0);
                        setStreamReady(false);
                      }}
                    />

                    <StreamOptionCard
                      title="Stream 2"
                      subtitle="Preview from http://192.168.8.221:8002/feed"
                      onClick={() => {
                        setSelectedStream(1);
                        setStreamReady(false);
                      }}
                    />
                  </Stack>
                </CardContent>
              </Card>
            ) : (
              <Card
                sx={{
                  borderRadius: "28px",
                  background: "rgba(15,23,42,0.82)",
                  overflow: "hidden",
                }}
              >
                <CardContent sx={{ p: 2 }}>
                  <Stack spacing={2}>
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      flexWrap="wrap"
                      gap={1}
                    >
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <Chip
                          label={`Viewing Stream ${selectedStream + 1}`}
                          sx={{
                            background: "rgba(37,99,235,0.16)",
                            color: "#93c5fd",
                            fontWeight: 700,
                          }}
                        />
                        <Chip
                          label={streamReady ? "Live" : "Waiting connection"}
                          sx={{
                            background: streamReady
                              ? "rgba(34,197,94,0.16)"
                              : "rgba(251,191,36,0.16)",
                            color: streamReady ? "#86efac" : "#fde68a",
                            fontWeight: 700,
                          }}
                        />
                      </Stack>

                      <Stack direction="row" spacing={1}>
                        <Button
                          variant="outlined"
                          startIcon={<ArrowBack />}
                          onClick={() => {
                            setSelectedStream(null);
                            setStreamReady(false);
                          }}
                          sx={{
                            borderColor: "rgba(148,163,184,0.26)",
                            color: "#cbd5e1",
                          }}
                        >
                          Change
                        </Button>

                        <Button
                          variant="contained"
                          startIcon={<OpenInFull />}
                          onClick={goFullscreen}
                        >
                          Fullscreen
                        </Button>
                      </Stack>
                    </Stack>

                    <Box
                      sx={{
                        position: "relative",
                        width: "100%",
                        minHeight: "70vh",
                        borderRadius: "22px",
                        overflow: "hidden",
                        background: "#000",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {feedUrl && (
                        <img
                          src={feedUrl}
                          alt={`Stream ${selectedStream + 1}`}
                          onLoad={handleImageLoad}
                          onError={handleImageError}
                          style={{
                            width: "100%",
                            height: "100%",
                            minHeight: "70vh",
                            objectFit: "contain",
                            display: "block",
                            background: "#000",
                          }}
                        />
                      )}

                      {(!streamReady || registering) && (
                        <Box
                          sx={{
                            position: "absolute",
                            inset: 0,
                            background: "rgba(2,6,23,0.60)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            px: 3,
                          }}
                        >
                          <Stack spacing={2} alignItems="center">
                            <CircularProgress />
                            <Typography
                              variant="h6"
                              sx={{ color: "#fff", textAlign: "center" }}
                            >
                              {registering
                                ? "Connecting device..."
                                : "Waiting for connection..."}
                            </Typography>
                          </Stack>
                        </Box>
                      )}

                      <Box
                        sx={{
                          position: "absolute",
                          top: 12,
                          left: 12,
                          right: 12,
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 1,
                          flexWrap: "wrap",
                          pointerEvents: "none",
                        }}
                      >
                        <Chip
                          label="Connected Device"
                          sx={{
                            background: "rgba(2,6,23,0.62)",
                            color: "#fff",
                          }}
                        />

                        <Chip
                          label={streamReady ? "Live Stream" : "Standby"}
                          sx={{
                            background: "rgba(2,6,23,0.62)",
                            color: streamReady ? "#86efac" : "#fde68a",
                          }}
                        />
                      </Box>
                    </Box>
                  </Stack>
                </CardContent>
              </Card>
            )}
          </Stack>
        </Box>
      </Box>
    </ThemeProvider>
  );
}