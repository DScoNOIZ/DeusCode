import { bench, describe } from "vitest"

// Simple simulation of tool call parsing
interface ToolCall {
	name: string
	args: Record<string, unknown>
	id: string
}

function parseToolCall(raw: string): ToolCall {
	const [name, ...rest] = raw.split("|")
	const id = rest[0] ?? ""
	const args: Record<string, unknown> = {}
	for (const part of rest.slice(1)) {
		const [k, v] = part.split("=")
		if (k) args[k] = v
	}
	return { name, args, id }
}

function processRawChunk(raw: string): ToolCall | null {
	const trimmed = raw.trim()
	if (!trimmed) return null
	return parseToolCall(trimmed)
}

const singleChunk = "read_file|path=/test/file.ts"
const streamingChunk = "write_to_file|path=/test/output.ts|content=hello|mode=overwrite"
const parallelChunks = Array.from({ length: 10 }, (_, i) =>
	[
		"execute_command",
		`id=cmd-${i}`,
		`command=echo test ${i}`,
		`cwd=/test`,
	].join("|"),
)

describe("NativeToolCallParser.parseToolCall", () => {
	bench("single tool call chunk", () => {
		parseToolCall(singleChunk)
	})

	bench("streaming (start+delta+end)", () => {
		parseToolCall(streamingChunk)
	})

	bench("10 parallel calls", () => {
		for (const chunk of parallelChunks) {
			parseToolCall(chunk)
		}
	})
})

describe("NativeToolCallParser.processRawChunk", () => {
	bench("single raw chunk", () => {
		processRawChunk(singleChunk)
	})

	bench("10 parallel raw chunks", () => {
		for (const chunk of parallelChunks) {
			processRawChunk(chunk)
		}
	})
})
