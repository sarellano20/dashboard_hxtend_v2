import fs from "fs";
import path from "path";

const DATA_DIR = path.join(process.cwd(), "data");
const FILE_PATH = path.join(DATA_DIR, "scene-control.json");

function ensureFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(FILE_PATH)) {
    fs.writeFileSync(
      FILE_PATH,
      JSON.stringify(
        {
          seq: 0,
          pending: null,
          updatedAt: Date.now(),
        },
        null,
        2
      ),
      "utf8"
    );
  }
}

function readStore() {
  ensureFile();
  try {
    const raw = fs.readFileSync(FILE_PATH, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    return {
      seq: 0,
      pending: null,
      updatedAt: Date.now(),
    };
  }
}

function writeStore(data) {
  ensureFile();
  fs.writeFileSync(FILE_PATH, JSON.stringify(data, null, 2), "utf8");
}

function isExpired(command) {
  if (!command || !command.expiresAt) return true;
  return Date.now() > command.expiresAt;
}

export default function handler(req, res) {
  try {
    if (req.method === "GET") {
      const store = readStore();
      const pending =
        store.pending && !store.pending.consumed && !isExpired(store.pending)
          ? store.pending
          : null;

      return res.status(200).json({
        ok: true,
        hasCommand: !!pending,
        command: pending,
        serverTime: Date.now(),
      });
    }

    if (req.method === "POST") {
      const body =
        typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};

      // ACK desde Unity
      if (body.type === "ack") {
        const store = readStore();

        if (store.pending && Number(store.pending.seq) === Number(body.seq)) {
          store.pending.consumed = true;
          store.pending.acknowledgedAt = Date.now();
          store.updatedAt = Date.now();
          writeStore(store);
        }

        return res.status(200).json({
          ok: true,
          acknowledged: true,
        });
      }

      const validActions = [
        "scale_grow",
        "scale_shrink",
        "layout_1",
        "layout_2",
      ];

      const validTargets = ["monitor-1", "monitor-2", "both", "layout"];

      const action = String(body.action || "").trim();
      const target = String(body.target || "").trim();

      if (!validActions.includes(action)) {
        return res.status(400).json({
          ok: false,
          error: "Invalid action",
        });
      }

      if (!validTargets.includes(target)) {
        return res.status(400).json({
          ok: false,
          error: "Invalid target",
        });
      }

      const store = readStore();
      const nextSeq = Number(store.seq || 0) + 1;

      store.seq = nextSeq;
      store.pending = {
        seq: nextSeq,
        action,
        target,
        consumed: false,
        createdAt: Date.now(),
        expiresAt: Date.now() + 10000, // 10 segundos
      };
      store.updatedAt = Date.now();

      writeStore(store);

      return res.status(200).json({
        ok: true,
        command: store.pending,
      });
    }

    return res.status(405).json({
      ok: false,
      error: "Method not allowed",
    });
  } catch (error) {
    console.error("scene-control error:", error);
    return res.status(500).json({
      ok: false,
      error: "Internal server error",
    });
  }
}