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
exports.V0CallbackClient = void 0;
const fs = __importStar(require("fs"));
const DEBUG_LOG = "/vercel/share/.v0-sync-state/v0-bridge-debug.log";
const PREVIEW_ENV_FILE = "/vercel/share/v0-next-shadcn/.env.development.local";
function debugLog(msg) {
    const timestamp = new Date().toISOString();
    const line = `${timestamp} ${msg}\n`;
    try {
        fs.appendFileSync(DEBUG_LOG, line);
    }
    catch {
        // ignore write errors
    }
    console.log(`[v0-bridge] ${msg}`);
}
function readCallbackUrlFromEnvFile() {
    try {
        if (!fs.existsSync(PREVIEW_ENV_FILE)) {
            debugLog(`Env file not found: ${PREVIEW_ENV_FILE}`);
            return undefined;
        }
        const content = fs.readFileSync(PREVIEW_ENV_FILE, "utf-8");
        for (const line of content.split("\n")) {
            const trimmed = line.trim();
            if (trimmed.startsWith("V0_CODE_SERVER_CALLBACK_URL=")) {
                let value = trimmed.slice("V0_CODE_SERVER_CALLBACK_URL=".length);
                if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
                    value = value.slice(1, -1);
                }
                return value;
            }
        }
        debugLog("V0_CODE_SERVER_CALLBACK_URL not found in env file");
        return undefined;
    }
    catch (error) {
        debugLog(`Failed to read env file: ${error}`);
        return undefined;
    }
}
class V0CallbackClient {
    constructor() {
        this.callbackUrl = readCallbackUrlFromEnvFile();
        if (this.callbackUrl) {
            debugLog(`Callback URL configured: ${this.callbackUrl}`);
        }
        else {
            debugLog("No callback URL configured (V0_CODE_SERVER_CALLBACK_URL not found in env file)");
        }
    }
    refreshCallbackUrl() {
        const newUrl = readCallbackUrlFromEnvFile();
        if (newUrl && newUrl !== this.callbackUrl) {
            this.callbackUrl = newUrl;
            debugLog(`Callback URL refreshed: ${this.callbackUrl}`);
        }
    }
    async sendEvent(event) {
        if (!this.callbackUrl) {
            debugLog(`Skipping event (no callback URL): ${event.type}`);
            return false;
        }
        try {
            debugLog(`Sending event: ${event.type}`);
            const response = await fetch(this.callbackUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(event),
                signal: AbortSignal.timeout(10000),
            });
            if (!response.ok) {
                debugLog(`Callback failed: ${response.status} ${response.statusText}`);
                return false;
            }
            debugLog(`Event sent successfully: ${event.type}`);
            return true;
        }
        catch (error) {
            debugLog(`Callback error for ${event.type}: ${error}`);
            return false;
        }
    }
    async sendEventWithRetry(event, maxRetries = 3) {
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            const success = await this.sendEvent(event);
            if (success)
                return true;
            if (attempt < maxRetries) {
                const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
                debugLog(`Retrying event ${event.type} in ${delay}ms (attempt ${attempt}/${maxRetries})`);
                await new Promise((resolve) => setTimeout(resolve, delay));
            }
        }
        return false;
    }
}
exports.V0CallbackClient = V0CallbackClient;
