import * as React from "react";
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from "@mui/material";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import VideocamRoundedIcon from "@mui/icons-material/VideocamRounded";

const HEALTH_URL = "/api/xreal-web/health";

export default function XrealStreamPreviewModal({ open, onClose }) {
  const [serverStatus, setServerStatus] = React.useState("checking");
  const [streamReady, setStreamReady] = React.useState(false);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [checkingStream, setCheckingStream] = React.useState(false);

  const streamUrl = React.useMemo(() => {
    return `/api/xreal-web/mjpeg?t=${refreshKey}`;
  }, [refreshKey]);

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

  const refreshAll = React.useCallback(async () => {
    setCheckingStream(true);
    setRefreshKey(Date.now());
    const ok = await checkServer();
    setStreamReady(ok);
    setCheckingStream(false);
  }, [checkServer]);

  React.useEffect(() => {
    if (!open) return;
    refreshAll();
  }, [open, refreshAll]);

  React.useEffect(() => {
    if (!open) return;

    const interval = setInterval(async () => {
      if (serverStatus === "online" && streamReady) return;
      await refreshAll();
    }, 4000);

    return () => clearInterval(interval);
  }, [open, serverStatus, streamReady, refreshAll]);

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
        </Stack>
      </DialogTitle>

      <DialogContent>
        <Stack spacing={2.5}>
          <Stack direction="row" justifyContent="flex-end">
            <Button
              variant="contained"
              startIcon={<RefreshRoundedIcon />}
              onClick={refreshAll}
              sx={{
                minWidth: 180,
                borderRadius: 3,
                textTransform: "none",
                fontWeight: 700,
                background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                boxShadow: "0 12px 30px rgba(37,99,235,0.28)",
              }}
            >
              Refresh Stream
            </Button>
          </Stack>

          <Box
            sx={{
              width: "100%",
              minHeight: 460,
              borderRadius: 4,
              overflow: "hidden",
              background: "#000",
              border: "1px solid rgba(148,163,184,0.14)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
            }}
          >
            {serverStatus !== "online" ? (
              <Stack spacing={1.2} alignItems="center">
                <Box
                  sx={{
                    width: 76,
                    height: 76,
                    borderRadius: "50%",
                    background: "rgba(37,99,235,0.14)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: "1px solid rgba(96,165,250,0.18)",
                  }}
                >
                  <VideocamRoundedIcon sx={{ color: "#60a5fa", fontSize: 34 }} />
                </Box>

                <Typography variant="h6" fontWeight={700}>
                  Waiting for server
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ color: "#94a3b8", textAlign: "center" }}
                >
                  Start the Python server so the POV stream can be received.
                </Typography>
              </Stack>
            ) : !streamReady ? (
              <Stack spacing={1.5} alignItems="center">
                <Box
                  sx={{
                    width: 84,
                    height: 84,
                    borderRadius: "50%",
                    background:
                      "radial-gradient(circle, rgba(37,99,235,0.22) 0%, rgba(37,99,235,0.10) 60%, rgba(37,99,235,0.04) 100%)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: "1px solid rgba(96,165,250,0.18)",
                  }}
                >
                  <VideocamRoundedIcon sx={{ color: "#60a5fa", fontSize: 36 }} />
                </Box>

                <Typography variant="h6" fontWeight={700}>
                  Detecting POV stream...
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ color: "#94a3b8", textAlign: "center", maxWidth: 420 }}
                >
                  {checkingStream
                    ? "Checking for incoming video from the connected glasses."
                    : "Waiting for the XREAL POV stream to become available automatically."}
                </Typography>
              </Stack>
            ) : (
              <Box
                component="img"
                key={streamUrl}
                src={streamUrl}
                alt="XREAL POV stream"
                sx={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  backgroundColor: "#000",
                }}
                onError={() => {
                  setStreamReady(false);
                }}
              />
            )}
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