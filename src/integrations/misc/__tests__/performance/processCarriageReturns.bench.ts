import { bench, describe } from "vitest"
import { processCarriageReturns, applyRunLengthEncoding, truncateOutput } from "../../extract-text"

// Test data generators from the existing benchmark file
const SEED = 12345
let seed = SEED

function random() {
	const x = Math.sin(seed++) * 10000
	return x - Math.floor(x)
}

function generateTestData(size: number, complexity: "simple" | "medium" | "complex" = "medium"): string {
	seed = SEED
	let result = ""
	for (let i = 0; i < size; i++) {
		const line = `Processing file ${i}: `
		if (random() < 0.3) {
			let progressUpdates: number
			switch (complexity) {
				case "simple":
					progressUpdates = Math.floor(random() * 5) + 1
					break
				case "medium":
					progressUpdates = Math.floor(random() * 20) + 1
					break
				case "complex":
					progressUpdates = Math.floor(random() * 50) + 1
					break
			}
			for (let p = 0; p < progressUpdates!; p++) {
				const progress = Math.floor((p / progressUpdates!) * 100)
				const progressChars = Math.max(0, p)
				const remainingChars = Math.max(0, 20 - p)
				const bar = `${line}[${"=".repeat(progressChars)}>${"-".repeat(remainingChars)}] ${progress}%\r`
				result += bar
			}
			result += `${line}[${"=".repeat(20)}] 100%\n`
		} else {
			result += `${line}Complete\n`
		}
		if (complexity === "complex" && random() < 0.1) {
			result += `\x1b[33mWarning: Slow operation detected\r\x1b[33mWarning: Fixed\x1b[0m\n`
			if (random() < 0.5) result += `処理中...\r已完成！\n`
			if (random() < 0.5) result += `Very long line with lots of text...\rShort\n`
		}
	}
	return result
}

const SMALL_DATA = generateTestData(10_000, "simple")
const MEDIUM_DATA = generateTestData(100_000, "medium")
const LARGE_DATA = generateTestData(500_000, "complex")

describe("processCarriageReturns throughput", () => {
	bench("10K rows (simple)", () => {
		processCarriageReturns(SMALL_DATA)
	})

	bench("100K rows (medium)", () => {
		processCarriageReturns(MEDIUM_DATA)
	})

	bench("500K rows (complex)", () => {
		processCarriageReturns(LARGE_DATA)
	})
})

describe("applyRunLengthEncoding", () => {
	bench("100K rows (medium)", () => {
		applyRunLengthEncoding(MEDIUM_DATA)
	})
})

describe("truncateOutput", () => {
	bench("100K rows, limit 1000", () => {
		truncateOutput(MEDIUM_DATA, 1000)
	})
})
