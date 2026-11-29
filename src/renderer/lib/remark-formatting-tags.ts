import type { Code, Html, InlineCode, Parent, Root, RootContent } from 'mdast'
import { markdownLineEnding, markdownSpace } from 'micromark-util-character'
import { decodeString } from 'micromark-util-decode-string'
import type { Processor } from 'unified'
import type { VFile } from 'vfile'

interface FormattingSpan extends Parent {
  type: 'formattingSpan'
  data: { hName: string }
}

declare module 'mdast' {
  interface PhrasingContentMap {
    formattingSpan: FormattingSpan
  }
  interface RootContentMap {
    formattingSpan: FormattingSpan
  }
}

const spanTag = /^<(\/?)(b|strong|i|em|s|del|u|ins|mark|sub|sup|kbd)[\t ]*>$/i
const standaloneTag = /^<(br|hr)[\t ]*\/?>[\t ]*$/i

function registerInlineCodeTags(processor: Processor) {
  const data = processor.data()
  const extensions = (data.micromarkExtensions ??= [])
  extensions.push({
    // Keep a complete inline <code> pair opaque even to Markdown constructs
    // that normally consume its body, such as emphasis, math and backticks.
    text: {
      60: {
        tokenize(effects, ok, nok) {
          type NextState = ReturnType<typeof ok>
          let inside = false
          let closing = false
          let nameIndex = 0
          effects.enter('htmlText')
          effects.enter('htmlTextData')
          return lessThan

          function lessThan(code: number | null): NextState {
            if (code !== 60) return nok(code)
            effects.consume(code)
            closing = false
            nameIndex = 0
            return tagName
          }

          function tagName(code: number | null): NextState {
            if (inside && !closing && nameIndex === 0 && code === 47) {
              closing = true
              effects.consume(code)
              return tagName
            }
            if (nameIndex < 4) {
              if (code !== null && String.fromCharCode(code).toLowerCase() === 'code'[nameIndex]) {
                nameIndex++
                effects.consume(code)
                return tagName
              }
            } else if (markdownSpace(code)) {
              effects.consume(code)
              return tagName
            } else if (code === 62) {
              // Retry at a later opener instead of absorbing it in an unclosed span.
              if (inside && !closing) return nok(code)
              effects.consume(code)
              if (closing) {
                effects.exit('htmlTextData')
                effects.exit('htmlText')
                return ok
              }
              inside = true
              return content
            }
            return inside ? content(code) : nok(code)
          }

          function content(code: number | null): NextState {
            if (code === null || markdownLineEnding(code)) return nok(code)
            if (code === 60) return lessThan(code)
            effects.consume(code)
            return content
          }
        },
      },
    },
  })
}

// End bare break/rule lines at the newline. A CommonMark HTML block would
// consume the following Markdown up to a blank line, including references.
function registerStandaloneTags(processor: Processor) {
  const data = processor.data()
  const extensions = (data.micromarkExtensions ??= [])
  extensions.push({
    flow: {
      60: {
        tokenize(effects, ok, nok) {
          const context = this
          const token = effects.enter('htmlFlow')
          effects.enter('htmlFlowData')
          return read

          function read(code: number | null) {
            if (code === null || markdownLineEnding(code)) {
              effects.exit('htmlFlowData')
              effects.exit('htmlFlow')
              const tag = standaloneTag.exec(context.sliceSerialize(token))?.[1].toLowerCase()
              // Within a paragraph <br> is already an inline token.
              return tag && (!context.interrupt || tag === 'hr') ? ok(code) : nok(code)
            }
            if (!markdownSpace(code) && !/[<>bhr/]/i.test(String.fromCharCode(code))) return nok(code)
            effects.consume(code)
            return read
          }
        },
      },
    },
  })
}

function codeBody(value: string) {
  const match = /^([\t \r\n]*)<code[\t ]*>([\s\S]*?)<\/code[\t ]*>([\t \r\n]*)$/i.exec(value)
  if (match && !/<\/code[\t ]*>/i.test(match[2])) {
    // In <pre>, whitespace on either side of the inner tags is preformatted too.
    return match[1] + match[2] + match[3]
  }
}

function readCodeTag(node: Html, block: boolean): Code | InlineCode | undefined {
  let body: string | undefined
  if (block) {
    body = /^[\t ]*<pre[\t ]*>([\s\S]*?)<\/pre[\t ]*>[\t ]*$/i.exec(node.value)?.[1]
    if (body === undefined || /<\/pre[\t ]*>/i.test(body)) return
    body = codeBody(body) ?? body
  } else {
    body = codeBody(node.value)
    if (body === undefined) return
  }
  // Decode only character references. Markdown backslash escapes are source code here.
  const value = body.replace(/&(?:#[\da-z]+|[a-z][\da-z]*);/gi, (reference) => decodeString(reference))
  return { type: block ? 'code' : 'inlineCode', value, position: node.position }
}

function formatChildren(parent: Parent) {
  for (const child of parent.children) {
    if ('children' in child) formatChildren(child)
  }
  if (!parent.children.some((child) => child.type === 'html')) return

  const block = ['root', 'blockquote', 'listItem', 'footnoteDefinition'].includes(parent.type)
  const result: RootContent[] = []
  const open: { tag: string; index: number }[] = []
  for (const child of parent.children) {
    if (child.type !== 'html') {
      result.push(child)
      continue
    }
    const standalone = standaloneTag.exec(child.value)?.[1].toLowerCase()
    if (standalone === 'br') {
      result.push({ type: 'break', position: child.position })
      continue
    }
    if (block && standalone === 'hr') {
      result.push({ type: 'thematicBreak', position: child.position })
      continue
    }
    const code = readCodeTag(child, block)
    if (code) {
      result.push(code)
      continue
    }
    const span = !block && spanTag.exec(child.value)
    if (!span) {
      // Keep unsupported HTML readable in long previews as well as in chat.
      // A complete HTML comment has no visible content.
      if (!(child.value.startsWith('<!--') && child.value.indexOf('-->') === child.value.length - 3)) {
        result.push({ type: 'text', value: child.value })
      }
      open.length = 0
      continue
    }
    const tag = span[2].toLowerCase()
    const last = open.at(-1)
    if (!span[1]) {
      open.push({ tag, index: result.length })
    } else if (last?.tag === tag) {
      const children = result.splice(last.index + 1)
      result[last.index] = { type: 'formattingSpan', data: { hName: tag }, children }
      open.pop()
      continue
    } else {
      // A mismatched closer must not format the rest of a streaming message.
      open.length = 0
    }
    result.push({ type: 'text', value: child.value })
  }
  parent.children = result
}

/** Interpret only bare formatting tokens that Markdown has already identified as HTML. */
export function remarkFormattingTags(this: Processor) {
  registerInlineCodeTags(this)
  registerStandaloneTags(this)
  return (tree: Root, file: VFile) => {
    if (String(file).includes('<')) formatChildren(tree)
  }
}
