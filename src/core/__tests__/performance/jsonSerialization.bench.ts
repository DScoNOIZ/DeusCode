import { bench, describe } from "vitest"

// Test data matching realistic conversation patterns
function generateMessages(count: number, withToolUse: boolean = false): Record<string, unknown>[] {
	const msgs: Record<string, unknown>[] = []
	for (let i = 0; i < count; i++) {
		const msg: Record<string, unknown> = {
			role: i % 2 === 0 ? "user" : "assistant",
			content: `This is message number ${i} with some realistic content that varies in length. `.repeat(5),
			ts: Date.now() + i,
		}
		if (withToolUse && i % 3 === 0) {
			msg.tool_use = {
				id: `tool-${i}`,
				name: ["read_file", "write_to_file", "execute_command", "search_files"][i % 4],
				input: { path: `/test/file-${i}.ts`, content: "some data" },
			}
		}
		msgs.push(msg)
	}
	return msgs
}

const smallMsgs = generateMessages(10)
const mediumMsgs = generateMessages(100, true)
const largeMsgs = generateMessages(1000, true)

describe("JSON serialization — ClineMessages", () => {
	bench("10 messages", () => {
		JSON.stringify(smallMsgs)
	})

	bench("100 messages", () => {
		JSON.stringify(mediumMsgs)
	})

	bench("1000 messages", () => {
		JSON.stringify(largeMsgs)
	})
})

describe("JSON round-trip (parse + stringify)", () => {
	const largeSerialized = JSON.stringify(largeMsgs)

	bench("1000 messages parse + stringify", () => {
		const parsed = JSON.parse(largeSerialized)
		JSON.stringify(parsed)
	})
})
