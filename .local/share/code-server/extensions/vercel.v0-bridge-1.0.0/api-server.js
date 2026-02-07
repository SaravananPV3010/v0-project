"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.V0BridgeApiServer = void 0;
const http = __importStar(require("http"));
const V0_BRIDGE_PORT = 9876;
class V0BridgeApiServer {
    constructor(handlers) {
        this.handlers = handlers;
        this.server = null;
    }
    start() {
        return new Promise((resolve, reject) => {
            this.server = http.createServer((req, res) => this.handleRequest(req, res));
            this.server.on("error", (err) => {
                console.error("[v0-bridge] API server error:", err);
                reject(err);
            });
            this.server.listen(V0_BRIDGE_PORT, "127.0.0.1", () => {
                console.log(`[v0-bridge] API server listening on 127.0.0.1:${V0_BRIDGE_PORT}`);
                resolve();
            });
        });
    }
    handleRequest(req, res) {
        const sendResponse = (statusCode, data) => {
            res.writeHead(statusCode, { "Content-Type": "application/json" });
            res.end(JSON.stringify(data));
        };
        if (req.method === "GET" && req.url === "/status") {
            const status = this.handlers.getStatus();
            sendResponse(200, { success: true, ...status });
            return;
        }
        if (req.method !== "POST") {
            sendResponse(405, { error: "Method not allowed" });
            return;
        }
        const chunks = [];
        let errorOccurred = false;
        req.setEncoding("utf8");
        req.on("data", (chunk) => chunks.push(chunk));
        req.on("error", (err) => {
            errorOccurred = true;
            console.error("[v0-bridge] Request error:", err);
            if (!res.headersSent) {
                sendResponse(500, { error: "Request error" });
            }
        });
        req.on("end", async () => {
            if (errorOccurred)
                return;
            let body;
            try {
                body = JSON.parse(chunks.join("") || "{}");
            }
            catch {
                sendResponse(400, { error: "Invalid JSON" });
                return;
            }
            try {
                const path = req.url || "/";
                console.log(`[v0-bridge] API request: ${path}`, body);
                switch (path) {
                    case "/set-readonly": {
                        const readonly = body.readonly;
                        const reason = body.reason;
                        if (typeof readonly !== "boolean") {
                            sendResponse(400, { error: "readonly must be a boolean" });
                            return;
                        }
                        this.handlers.setReadonly(readonly, typeof reason === "string" ? reason : undefined);
                        sendResponse(200, { success: true });
                        break;
                    }
                    case "/reload-files": {
                        const files = body.files;
                        if (!Array.isArray(files) || !files.every((f) => typeof f === "string")) {
                            sendResponse(400, { error: "files must be an array of strings" });
                            return;
                        }
                        await this.handlers.reloadFiles(files);
                        sendResponse(200, { success: true });
                        break;
                    }
                    case "/set-theme": {
                        const theme = body.theme;
                        if (theme !== "light" && theme !== "dark") {
                            sendResponse(400, { error: "theme must be 'light' or 'dark'" });
                            return;
                        }
                        this.handlers.setTheme(theme);
                        sendResponse(200, { success: true });
                        break;
                    }
                    case "/set-workspace-name": {
                        const name = body.name;
                        if (typeof name !== "string") {
                            sendResponse(400, { error: "name must be a string" });
                            return;
                        }
                        this.handlers.setWorkspaceName(name);
                        sendResponse(200, { success: true });
                        break;
                    }
                    default:
                        sendResponse(404, { error: `Unknown endpoint: ${path}` });
                }
            }
            catch (err) {
                console.error("[v0-bridge] API request error:", err);
                const message = err instanceof Error ? err.message : String(err);
                sendResponse(500, { error: message });
            }
        });
    }
    dispose() {
        if (this.server) {
            this.server.close();
            this.server = null;
            console.log("[v0-bridge] API server closed");
        }
    }
}
exports.V0BridgeApiServer = V0BridgeApiServer;
