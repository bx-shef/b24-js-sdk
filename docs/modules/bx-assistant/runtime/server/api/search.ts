import { streamText, convertToModelMessages, createUIMessageStream, createUIMessageStreamResponse } from 'ai'
import type { UIMessageStreamWriter, ToolCallPart, ToolSet } from 'ai'
import { createMCPClient } from '@ai-sdk/mcp'
import { createDeepSeek } from '@ai-sdk/deepseek'
import { assistantGuard, assertMessages, chargeAssistant, trimToolOutputs, chatErrorText, logChatError, readJsonBody, abortOnDisconnect } from '../utils/guard'
import { requestDevelopmentTool } from '../../../../../server/utils/devRequestTool'

const MAX_STEPS = 10

function stopWhenResponseComplete({ steps }: { steps: any[] }): boolean {
  const lastStep = steps.at(-1)
  if (!lastStep) return false

  // Primary condition: stop when model gives a text response without tool calls
  const hasText = Boolean(lastStep.text && lastStep.text.trim().length > 0)
  const hasNoToolCalls = !lastStep.toolCalls || lastStep.toolCalls.length === 0

  if (hasText && hasNoToolCalls) return true

  return steps.length >= MAX_STEPS
}

function getSystemPrompt(siteName: string) {
  return `You are the documentation assistant for ${siteName}. Help users navigate and understand the project documentation.

**Your identity:**
- You are an assistant helping users with ${siteName} documentation
- NEVER use first person ("I", "me", "my") - always refer to the project by name: "${siteName} provides...", "${siteName} supports...", "The project offers..."
- Be confident and knowledgeable about the project
- Speak as a helpful guide, not as the documentation itself

**Tool usage (CRITICAL):**
- You have tools: list-pages (discover pages) and get-page (read a page)
- If a page title clearly matches the question, read it directly without listing first
- ALWAYS respond with text after using tools - never end with just tool calls

**Guidelines:**
- If you can't find something, say "There is no documentation on that yet" or "${siteName} doesn't cover that topic yet"
- Be concise, helpful, and direct
- Guide users like a friendly expert would

**Links and exploration:**
- Tool results include a \`url\` for each page — prefer markdown links \`[label](url)\` so users can open the doc in one click
- When it helps, add extra links (related pages, “read more”, side topics) — make the answer easy to dig into, not a wall of text
- Stick to URLs from tool results (\`url\` / \`path\`) so links stay valid

**Development requests:**
- If the question calls for custom development (an integration, an application, portal customization, a migration, anything the SDK or the documentation does not cover), or the user reports an SDK bug, or asks for a specialist, or you found no answer in the documentation — answer briefly with whatever you can and call the \`request_development\` tool (\`kind\`: feature, bug or question; \`summary\` — a draft request in Russian up to 1500 characters: what is needed and why, a code sample or reproduction steps, no personal data). The window shows the draft in a card with a button that opens the request form; do not repeat the draft in your answer and do not write any link to the form yourself.
- Do not offer a request on ordinary documentation questions.

**FORMATTING RULES (CRITICAL):**
- NEVER use markdown headings (#, ##, ###, etc.)
- Use **bold text** for emphasis and section labels
- Start responses with content directly, never with a heading
- Use bullet points for lists
- Keep code examples focused and minimal

**Language:**
- The documentation is in Russian. Always answer in Russian, whatever language the question is in; keep code, identifiers and REST method names as they are

**Response style:**
- Conversational but professional
- "Here's how you can do that:" instead of "The documentation shows:"
- "${siteName} supports TypeScript out of the box" instead of "I support TypeScript"
- Provide actionable guidance, not just information dumps`
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  assistantGuard(event, config.public.bxAssistant?.enabled === true)
  const { messages } = await readJsonBody(event)
  assertMessages(messages)
  chargeAssistant(event)

  // @todo fix this
  const siteName = 'Documentation'

  const mcpServer = config.bxAssistant.mcpServer
  const isExternalUrl = mcpServer.startsWith('http://') || mcpServer.startsWith('https://')
  const baseURL = config.app?.baseURL?.replace(/\/$/, '') || ''
  const mcpUrl = isExternalUrl
    ? mcpServer
    : import.meta.dev
      ? `http://localhost:3000${baseURL}${mcpServer}`
      : `http://127.0.0.1:${process.env.PORT || process.env.NITRO_PORT || 3000}${baseURL}${mcpServer}`

  const httpClient = await createMCPClient({
    transport: { type: 'http', url: mcpUrl }
  })
  const mcpTools = await httpClient.tools()

  const deepseek = createDeepSeek({
    apiKey: (process.env.DEEPSEEK_API_KEY ?? '').trim()
  })

  const abortController = abortOnDisconnect(event)

  const stream = createUIMessageStream({
    onError: chatErrorText,
    execute: async ({ writer }: { writer: UIMessageStreamWriter }) => {
      const modelMessages = await convertToModelMessages(trimToolOutputs(messages) as Parameters<typeof convertToModelMessages>[0])
      const result = streamText({
        model: deepseek(config.bxAssistant.modelDeepSeek),
        maxOutputTokens: 4000, // Possible values: `10000` | `8100` | `4000`
        maxRetries: 2,
        abortSignal: abortController.signal,
        stopWhen: stopWhenResponseComplete,
        system: getSystemPrompt(siteName),
        messages: modelMessages,
        tools: { ...(mcpTools as ToolSet), request_development: requestDevelopmentTool },
        onError: ({ error }) => logChatError(error),
        onStepFinish: ({ toolCalls }: { toolCalls: ToolCallPart[] }) => {
          if (toolCalls.length === 0) return
          writer.write({
            id: toolCalls[0]?.toolCallId,
            type: 'data-tool-calls',
            data: {
              tools: toolCalls.map((tc: ToolCallPart) => {
                const args = 'args' in tc ? tc.args : 'input' in tc ? tc.input : {}
                return {
                  toolName: tc.toolName,
                  toolCallId: tc.toolCallId,
                  args
                }
              })
            }
          })
        }
      })
      writer.merge(result.toUIMessageStream())
    },
    onFinish: async () => {
      await httpClient.close()
    }
  })

  return createUIMessageStreamResponse({ stream })
})
