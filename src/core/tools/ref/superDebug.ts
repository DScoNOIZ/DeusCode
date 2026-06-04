/**
 * Super Debug Logger — central debug mechanism for Zoo-Code
 *
 * Writes to three log files in the user's project root:
 *   1. {cwd}/crt-debug.log     — CRT logs (Content Reference Tool)
 *   2. {cwd}/debug-log/zoo-debug.log — system log for ALL components
 *   3. {cwd}/crt-trace.log    — trace-level CRT logs (only when ZOO_TRACE=1)
 *
 * Control:
 *   - VSCode setting: zoo-code.debug = true/false
 *   - Environment variable: ZOO_DEBUG=1
 *   - Environment variable: ZOO_TRACE=1 (enables trace-level logging)
 *   - Programmatic: ZooDebug.setEnabled(true)
 *
 * Log levels (always written to file when enabled):
 *   trace   — ultra-detailed CRT flow (only crt-trace.log, needs ZOO_TRACE=1)
 *   info    — informational messages (all calls, steps)
 *   warn    — warnings + console.warn
 *   error   — errors + console.error
 *
 * CRT-specific methods (write to both files):
 *   call()    — tool invocation
 *   crt()     — CRT message
 *   success() — successful ref resolution
 *   execute() — tool execution
 */

import * as fs from "fs"
import * as path from "path"

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let enabled = false
let initialized = false
let debugLogPath: string | null = null
let crtLogPath: string | null = null
let traceLogPath: string | null = null
let traceEnabled = false

// ---------------------------------------------------------------------------
// Session Summary Counters
// ---------------------------------------------------------------------------

export interface SessionCounters {
	/** Total number of resolveRef calls */
	calls: number
	/** Total number of successful resolutions */
	successes: number
	/** Total number of failed resolutions */
	errors: number
	/** Breakdown by source type */
	bySource: Record<string, { calls: number; successes: number; errors: number }>
	/** Breakdown by resolution method */
	byMethod: Record<string, number>
	/** Session start timestamp */
	startedAt: string
}

let sessionCounters: SessionCounters = createEmptyCounters()

function createEmptyCounters(): SessionCounters {
	return {
		calls: 0,
		successes: 0,
		errors: 0,
		bySource: {},
		byMethod: {},
		startedAt: new Date().toISOString(),
	}
}

function ensureSourceCounter(source: string): void {
	if (!sessionCounters.bySource[source]) {
		sessionCounters.bySource[source] = { calls: 0, successes: 0, errors: 0 }
	}
}

// ---------------------------------------------------------------------------
// Console interceptors (save originals for restore)
// ---------------------------------------------------------------------------

const consoleOriginal = {
	log: console.log,
	warn: console.warn,
	error: console.error,
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

// ─── Log rotation: max file size (10 MB) ────────────────────────────────────

const MAX_LOG_SIZE = 10 * 1024 * 1024 // 10 MB

function rotateLogIfNeeded(logPath: string): void {
	try {
		const stat = fs.statSync(logPath)
		if (stat.size > MAX_LOG_SIZE) {
			const rotatedPath = `${logPath}.old`
			fs.renameSync(logPath, rotatedPath)
		}
	} catch {
		// File doesn't exist yet or can't stat — no rotation needed
	}
}

function writeFile(logPath: string | null, prefix: string, context: string, message: string, data?: unknown): void {
	if (!logPath || !enabled) return
	try {
		rotateLogIfNeeded(logPath)
		const timestamp = new Date().toISOString()
		const dataStr = data !== undefined ? ` ${JSON.stringify(data)}` : ""
		const line = `[${timestamp}] [${prefix}] [${context}] ${message}${dataStr}\n`
		fs.appendFileSync(logPath, line, "utf8")
	} catch {
		// Silent fail — logging should never break the app
	}
}

/**
 * Write to trace log only (no rotation check for trace — it's separate).
 * Only writes when ZOO_TRACE=1.
 */
function writeTrace(context: string, message: string, data?: unknown): void {
	if (!traceLogPath || !traceEnabled) return
	try {
		const timestamp = new Date().toISOString()
		const dataStr = data !== undefined ? ` ${JSON.stringify(data)}` : ""
		const line = `[${timestamp}] [TRACE] [${context}] ${message}${dataStr}\n`
		fs.appendFileSync(traceLogPath, line, "utf8")
	} catch {
		// Silent fail
	}
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Initialize the super-logger.
 * Called once when a task starts (from Task.ts or BaseTool.ts).
 *
 * @param cwd  — project root (task.cwd)
 * @param flag — enable logging (true=on)
 */
export function initDebugLog(cwd: string, flag: boolean): void {
	if (initialized) return
	initialized = true
	enabled = flag
	traceEnabled = process.env.ZOO_TRACE === "1"
	if (!enabled) return

	try {
		// Create debug-log/ directory
		const logDir = path.join(cwd, "debug-log")
		fs.mkdirSync(logDir, { recursive: true })

		debugLogPath = path.join(logDir, "zoo-debug.log")
		crtLogPath = path.join(cwd, "crt-debug.log")

		// Session markers
		const sessionLine = `[${new Date().toISOString()}] [SESSION] === ZOO-DEBUG SESSION STARTED ===\n`
		fs.appendFileSync(debugLogPath, sessionLine, "utf8")
		fs.appendFileSync(crtLogPath, sessionLine, "utf8")

		// Trace log (only when ZOO_TRACE=1)
		if (traceEnabled) {
			traceLogPath = path.join(cwd, "crt-trace.log")
			fs.appendFileSync(traceLogPath, sessionLine, "utf8")
			fs.appendFileSync(
				traceLogPath,
				`[${new Date().toISOString()}] [SESSION] ZOO_TRACE=1 — trace logging enabled\n`,
				"utf8",
			)
		}

		// Reset session counters
		sessionCounters = createEmptyCounters()

		// Patch console.log/warn/error — all console.* calls go to zoo-debug.log
		console.log = (...args: unknown[]) => {
			consoleOriginal.log(...args)
			writeFile(debugLogPath, "CONSOLE:LOG", "", args.map((a) => String(a)).join(" "))
		}
		console.warn = (...args: unknown[]) => {
			consoleOriginal.warn(...args)
			writeFile(debugLogPath, "CONSOLE:WARN", "", args.map((a) => String(a)).join(" "))
		}
		console.error = (...args: unknown[]) => {
			consoleOriginal.error(...args)
			writeFile(debugLogPath, "CONSOLE:ERROR", "", args.map((a) => String(a)).join(" "))
		}

		info("SUPER-DEBUG", "Session started", { cwd, debugLogPath, crtLogPath, traceEnabled })
	} catch (err) {
		// If we can't even create the log directory, disable silently
		enabled = false
		initialized = false
		consoleOriginal.error("[ZooDebug] Failed to initialize:", err)
	}
}

/**
 * Enable/disable logging on the fly.
 */
export function setDebugEnabled(flag: boolean): void {
	enabled = flag
}

/**
 * Current logger state.
 */
export function isDebugEnabled(): boolean {
	return enabled
}

/**
 * Whether trace logging is active (ZOO_TRACE=1).
 */
export function isTraceEnabled(): boolean {
	return traceEnabled
}

/**
 * Restore original console.* methods (for tests).
 */
export function restoreConsole(): void {
	console.log = consoleOriginal.log
	console.warn = consoleOriginal.warn
	console.error = consoleOriginal.error
}

// ---------------------------------------------------------------------------
// Logging methods
// ---------------------------------------------------------------------------

/**
 * Trace-level message — written ONLY to crt-trace.log.
 * Ultra-detailed logging for CRT flow debugging.
 * Only writes when ZOO_TRACE=1.
 *
 * @param context — component context (e.g. "INLINE_REFS", "RESOLVE_REF")
 * @param message — trace message
 * @param data    — optional structured data
 */
export function trace(context: string, message: string, data?: unknown): void {
	writeTrace(context, message, data)
}

/**
 * Informational message — written to zoo-debug.log.
 * Always writes if logging is enabled (info level).
 */
export function info(context: string, message: string, data?: unknown): void {
	writeFile(debugLogPath, "INFO", context, message, data)
}

/**
 * Warning — written to zoo-debug.log + console.warn.
 */
export function warn(context: string, message: string, data?: unknown): void {
	consoleOriginal.warn(`[${context}] ${message}`, data)
	writeFile(debugLogPath, "WARN", context, message, data)
}

/**
 * Error — written to zoo-debug.log + console.error.
 */
export function error(context: string, message: string, data?: unknown): void {
	consoleOriginal.error(`[${context}] ${message}`, data)
	writeFile(debugLogPath, "ERROR", context, message, data)
}

// ---------------------------------------------------------------------------
// CRT-specific methods (write to BOTH files)
// ---------------------------------------------------------------------------

/**
 * CRT tool invocation — written to crt-debug.log + zoo-debug.log.
 * Matches the [CALL] format from the documented protocol.
 */
export function callCrt(context: string, toolName: string, params?: unknown): void {
	writeFile(debugLogPath, "CRT:CALL", context, `${toolName}`, params)
	writeFile(crtLogPath, "CALL", context, `${toolName}`, params)
}

/**
 * CRT message — written to crt-debug.log + zoo-debug.log.
 */
export function logCrt(context: string, message: string, data?: unknown): void {
	writeFile(debugLogPath, "CRT", context, message, data)
	writeFile(crtLogPath, "CRT", context, message, data)
}

/**
 * Successful ref resolution — written to crt-debug.log + zoo-debug.log.
 * Matches the [SUCCESS] format.
 */
export function successCrt(context: string, detail: string, data?: unknown): void {
	writeFile(debugLogPath, "CRT:SUCCESS", context, detail, data)
	writeFile(crtLogPath, "SUCCESS", context, detail, data)
}

/**
 * Tool execution with ref — written to crt-debug.log + zoo-debug.log.
 * Matches the [EXECUTE] format.
 */
export function executeCrt(context: string, detail: string, data?: unknown): void {
	writeFile(debugLogPath, "CRT:EXECUTE", context, detail, data)
	writeFile(crtLogPath, "EXECUTE", context, detail, data)
}

// ---------------------------------------------------------------------------
// Performance Timer
// ---------------------------------------------------------------------------

/**
 * Performance timing result for resolveRef operations.
 */
export interface PerfTiming {
	/** Total time in ms */
	totalMs: number
	/** File read time in ms (0 for non-file sources) */
	fileReadMs: number
	/** AST resolution time in ms */
	astMs: number
	/** Fallback/selector resolution time in ms */
	fallbackMs: number
}

/**
 * Start a performance timer. Returns a function that, when called,
 * records the elapsed time and returns a PerfTiming.
 *
 * Usage:
 *   const stop = startPerfTimer()
 *   // ... file read ...
 *   const timing = stop({ fileReadMs: 3, astMs: 4, fallbackMs: 1 })
 */
export function startPerfTimer(): (partials: Omit<PerfTiming, "totalMs">) => PerfTiming {
	const start = performance.now()
	return (partials: Omit<PerfTiming, "totalMs">): PerfTiming => {
		const totalMs = Math.round(performance.now() - start)
		return { totalMs, ...partials }
	}
}

/**
 * Log performance timing for resolveRef to crt-debug.log.
 */
export function logPerf(timing: PerfTiming, context: string): void {
	writeFile(
		crtLogPath,
		"CRT:PERF",
		context,
		`resolveRef took ${timing.totalMs}ms (file read: ${timing.fileReadMs}ms, AST: ${timing.astMs}ms, fallback: ${timing.fallbackMs}ms)`,
	)
}

// ---------------------------------------------------------------------------
// Session Summary
// ---------------------------------------------------------------------------

/**
 * Record a CRT call for session summary.
 */
export function recordCrtCall(source: string): void {
	sessionCounters.calls++
	ensureSourceCounter(source)
	sessionCounters.bySource[source].calls++
}

/**
 * Record a successful CRT resolution for session summary.
 */
export function recordCrtSuccess(source: string, method: string): void {
	sessionCounters.successes++
	ensureSourceCounter(source)
	sessionCounters.bySource[source].successes++
	sessionCounters.byMethod[method] = (sessionCounters.byMethod[method] || 0) + 1
}

/**
 * Record a failed CRT resolution for session summary.
 */
export function recordCrtError(source: string): void {
	sessionCounters.errors++
	ensureSourceCounter(source)
	sessionCounters.bySource[source].errors++
}

/**
 * Get current session counters (for testing/inspection).
 */
export function getSessionCounters(): SessionCounters {
	return { ...sessionCounters, bySource: { ...sessionCounters.bySource }, byMethod: { ...sessionCounters.byMethod } }
}

/**
 * Write session summary to both log files.
 * Called on task disposal.
 */
export function writeSessionSummary(): void {
	const duration = Date.now() - new Date(sessionCounters.startedAt).getTime()
	const summary = {
		durationMs: duration,
		calls: sessionCounters.calls,
		successes: sessionCounters.successes,
		errors: sessionCounters.errors,
		bySource: sessionCounters.bySource,
		byMethod: sessionCounters.byMethod,
	}

	const summaryLines = [
		`[${new Date().toISOString()}] [SESSION:SUMMARY] === CRT Session Summary ===`,
		`  Duration: ${duration}ms`,
		`  Total calls: ${sessionCounters.calls}`,
		`  Successes: ${sessionCounters.successes}`,
		`  Errors: ${sessionCounters.errors}`,
		`  By source: ${JSON.stringify(sessionCounters.bySource)}`,
		`  By method: ${JSON.stringify(sessionCounters.byMethod)}`,
		`[${new Date().toISOString()}] [SESSION:SUMMARY] === END SUMMARY ===`,
	].join("\n")

	try {
		if (debugLogPath) {
			fs.appendFileSync(debugLogPath, summaryLines + "\n", "utf8")
		}
		if (crtLogPath) {
			fs.appendFileSync(crtLogPath, summaryLines + "\n", "utf8")
		}
		if (traceLogPath && traceEnabled) {
			fs.appendFileSync(traceLogPath, summaryLines + "\n", "utf8")
		}
	} catch {
		// Silent fail
	}
}
