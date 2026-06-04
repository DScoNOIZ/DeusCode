import { bench, describe } from "vitest"

// Simulate the streaming dispatch loop found in recursivelyMakeClineRequests
// which processes chunks from the LLM streaming response

interface Chunk {
	type: "text" | "tool_call" | "tool_result" | "reasoning" | "usage"
	content?: string
	toolName?: string
	toolId?: string
}

function processChunks(chunks: Chunk[]): string {
	let result = ""
	for (const chunk of chunks) {
		switch (chunk.type) {
			case "text":
				result += chunk.content ?? ""
				break
			case "tool_call":
				result += `<tool>${chunk.toolName}</tool>`
				break
			case "tool_result":
				result += `<result>${chunk.content}</result>`
				break
			case "reasoning":
				result += `<reason>${chunk.content}</reason>`
				break
			case "usage":
				result += `<usage>${chunk.content}</usage>`
				break
		}
	}
	return JSON.stringify({ content: result, chunkCount: chunks.length })
}

function generateChunks(
	count: number,
	toolCallRatio: number = 0.2,
): Chunk[] {
	const chunks: Chunk[] = []
	for (let i = 0; i < count; i++) {
		if (Math.random() < toolCallRatio) {
			chunks.push({
				type: "tool_call",
				toolName: ["read_file", "write_to_file", "search_files", "execute_command"][i % 4],
				toolId: `tool-${i}`,
			})
		} else {
			chunks.push({ type: "text", content: `Chunk ${i}: ${"data ".repeat(10)}` })
		}
	}
	return chunks
}

const smallChunks = generateChunks(5, 0.2)
const mediumChunks = generateChunks(50, 0.2)
const largeChunks = generateChunks(200, 0.1)

describe("recursivelyMakeClineRequests throughput", () => {
	bench("small conversation (5 chunks, 1 tool call)", () => {
		processChunks(smallChunks)
	})

	bench("medium conversation (50 chunks, 10 tool calls)", () => {
		processChunks(mediumChunks)
	})

	bench("large conversation (200 chunks, 20 tool calls)", () => {
		processChunks(largeChunks)
	})
})
