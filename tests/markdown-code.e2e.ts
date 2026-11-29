import { expect, test } from './fixtures/desktop'
import { fixtureMessage } from './fake-server'

// Markdown-like content inside a fence is part of the source being copied.
const samples = [
  ['py', 'def caption():\n    label = "**功率** <br>"\n\n    return label'],
  ['JS', 'const label = "<kbd>Esc</kbd>";\nconsole.log(label);'],
  ['ts', 'type Item = { watts: number }\nconst item: Item = { watts: 65 }'],
  ['jsx', 'export const Label = () => <b>USB</b>'],
  ['tsx', 'export const Label = ({ watts }: { watts: number }) => <b>{watts}</b>'],
  ['html', '<p>端口<br>功率</p>\n<kbd>Esc</kbd>'],
  ['css', '.label::after { content: "<br>"; }'],
  ['scss', '$ink: #222;\n.label { color: $ink; }'],
  ['md', '# 标题\n\n**加粗**、`源代码` 和 <br>'],
  ['bash', 'label="65 W"\nprintf "%s\\n" "$label"'],
  ['pwsh', '$label = "65 W"\nWrite-Output $label'],
  ['console', '$ echo ready\nready'],
  ['json', '{\n  "label": "<br>",\n  "watts": 65\n}'],
  ['yml', 'ports:\n  - name: USB-C\n    watts: 65'],
  ['toml', '[charger]\nwatts = 65'],
  ['xml', '<charger watts="65">USB-C</charger>'],
  ['ini', '[charger]\nwatts=65'],
  ['sql', "SELECT '<br>' AS label, 65 AS watts;"],
  ['gql', 'query Charger {\n  charger { watts }\n}'],
  ['c', 'int watts(void) {\n    return 65;\n}'],
  ['rs', 'fn watts() -> u32 { 65 }'],
  ['go', 'package main\n\nfunc watts() int {\n\treturn 65\n}'],
  ['java', 'class Charger {\n    int watts() { return 65; }\n}'],
  ['kt', 'data class Charger(val watts: Int = 65)'],
  ['php', '<?php\n$watts = 65;\necho $watts;'],
  ['swift', 'let watts: Int = 65\nprint(watts)'],
  ['diff', '@@ -1 +1 @@\n-watts = 30\n+watts = 65'],
] as const

test('common code fences load their bundled grammars and copy the exact source', async ({ desktop }) => {
  const { server, page, electron, errors } = desktop
  const fences = samples.map(([language, source]) => {
    const lines = ['```' + language, ...source.split('\n'), '```']
    if (language === 'py') return '- Python\n\n' + lines.map((line) => '  ' + line).join('\n')
    if (language === 'html') return lines.map((line) => '> ' + line).join('\n')
    return lines.join('\n')
  })
  const table = '| 源码 | 显示 |\n| --- | --- |\n| `<br>` 和 `a\\|b` | 名称<br>型号 |'
  server.messages.set('design', [fixtureMessage('common-code', 1, [table, ...fences].join('\n\n'))])
  await page.getByTestId('session-design').click()
  const message = page.getByTestId('chat-design').locator('.agent-message')
  await expect(message.getByRole('cell').first().locator('code')).toHaveText(['<br>', 'a|b'])
  await expect(message.getByRole('cell').nth(1)).toHaveJSProperty('innerText', '名称\n型号')
  await expect(message.locator('li [data-hapi-code-block]')).toHaveCount(1)
  await expect(message.locator('blockquote [data-hapi-code-block]')).toHaveCount(1)

  const blocks = message.locator('[data-hapi-code-block]')
  await expect(blocks).toHaveCount(samples.length)
  for (const [index, [language, source]] of samples.entries()) {
    await test.step(language, async () => {
      const block = blocks.nth(index)
      const cells = block.locator('[data-code-cell]')
      await expect(
        cells.locator('span[style*="--shiki-light"][style*="--shiki-dark"]').first(),
      ).toBeAttached()
      expect(await cells.allTextContents()).toEqual(source.split('\n'))
      await expect(cells.locator('br, kbd, b')).toHaveCount(0)
      await block.locator('[data-hapi-code-copy]').click()
      await expect.poll(() => electron.evaluate(({ clipboard }) => clipboard.readText())).toBe(source)
    })
  }
  expect(errors).toEqual([])
})

test('the production preview worker preserves HTML code examples and copies their original whitespace', async ({
  desktop,
}) => {
  const { server, page, electron, errors } = desktop
  const block = ['\tif (a < b) {', '  **原样** <br> \\(x\\)', '', '| A | B |', '| --- |', '}'].join('\n')
  const content = [
    '按 <code>**标签** &lt;br&gt; \\(a\\)</code> 查看。端口<br>功率。',
    '<pre><code>' + block.replace('a < b', 'a &lt; b') + '</code></pre>',
    '后续段落。\n\n'.repeat(160),
  ].join('\n\n')
  server.messages.set('design', [fixtureMessage('html-code', 1, content)])
  await page.getByTestId('session-design').click()
  const message = page.getByTestId('chat-design').locator('.agent-message')
  await message.getByRole('button', { name: '预览', exact: true }).click()
  const preview = message.getByRole('region', { name: 'Markdown 渲染预览' })
  await expect(preview.locator('p code')).toHaveText('**标签** <br> \\(a\\)')
  await expect(preview.locator('p br')).toHaveCount(1)
  const codeBlock = preview.locator('[data-hapi-code-block]')
  await expect.poll(() => codeBlock.locator('[data-code-cell]').allTextContents()).toEqual(block.split('\n'))
  await codeBlock.locator('[data-hapi-code-copy]').click()
  await expect.poll(() => electron.evaluate(({ clipboard }) => clipboard.readText())).toBe(block)
  await message.locator('.virtual-markdown-content > .virtual-text-toolbar [data-hapi-code-copy]').click()
  await expect.poll(() => electron.evaluate(({ clipboard }) => clipboard.readText())).toBe(content)
  expect(errors).toEqual([])
})
