import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { Parameters } from "../api/Parameters";

export function useXrealStatus() {
  const socketRef = useRef(null);

  const [xrealStatus, setXrealStatus] = useState({
    connected: false,
    deviceName: "",
    battery: 0,
    connectedSeconds: 0,
    lastSeen: null,
  });

  const loadInitialStatus = async () => {
    try {
      const res = await fetch(`${Parameters.socketUrl || Parameters.url}/xreal/status`);
      const respjson = await res.json();

      if (respjson?.status === "ok" && respjson?.data) {
        setXrealStatus({
          connected: !!respjson.data.connected,
          deviceName: respjson.data.deviceName || "HXTEND Glasses",
          battery: respjson.data.battery ?? 0,
          connectedSeconds: respjson.data.connectedSeconds ?? 0,
          lastSeen: respjson.data.lastSeen || null,
        });
      }
    } catch (error) {
      console.log("Initial XREAL status error:", error);
    }
  };

  useEffect(() => {
    loadInitialStatus();

    socketRef.current = io(Parameters.socketUrl || Parameters.url, {
      transports: ["websocket"],
    });

    socketRef.current.on("connect", () => {
      console.log("Dashboard socket connected:", socketRef.current.id);
    });

    socketRef.current.on("xreal_status_changed", (payload) => {
      console.log("Realtime xreal update:", payload);

      if (payload?.status === "ok" && payload?.data) {
        setXrealStatus({
          connected: !!payload.data.connected,
          deviceName: payload.data.deviceName || "HXTEND Glasses",
          battery: payload.data.battery ?? 0,
          connectedSeconds: payload.data.connectedSeconds ?? 0,
          lastSeen: payload.data.lastSeen || null,
        });
      }
    });

    socketRef.current.on("disconnect", () => {
      console.log("Dashboard socket disconnected");
    });

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, []);

  return { xrealStatus, setXrealStatus, reloadXrealStatus: loadInitialStatus };
}