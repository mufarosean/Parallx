import { test, expect, setupCanvasPage, setContent } from './fixtures';
import type { Page } from '@playwright/test';

const MOCK_CHAT_MODEL = (process.env.PARALLX_TEST_CHAT_MODEL || 'gpt-oss:20b').trim();
const MOCK_CHAT_FAMILY = MOCK_CHAT_MODEL.startsWith('gpt-oss') ? 'gptoss' : 'qwen2';

async function waitForChatReady(page: Page): Promise<void> {
  const chatWidget = page.locator('.parallx-chat-widget');
  if (await chatWidget.isVisible().catch(() => false)) {
    return;
  }

  await page.keyboard.press('Control+Shift+I');
  await chatWidget.waitFor({ state: 'visible', timeout: 10_000 });
}

async function openChatPanel(page: Page): Promise<void> {
  await waitForChatReady(page);
  const sidebar = page.locator('.parallx-chat-session-sidebar--visible');
  if (await sidebar.isVisible().catch(() => false)) {
    const historyBtn = page.locator('.parallx-chat-title-action--history');
    if (await historyBtn.isVisible().catch(() => false)) {
      await historyBtn.click();
      await page.waitForTimeout(300);
    }
  }

  await page.waitForFunction(() => {
    const host = window as unknown as {
      __parallx_chat_debug__?: unknown;
    };
    return !!host.__parallx_chat_debug__;
  }, { timeout: 10_000 });
}

async function startNewChatSession(page: Page): Promise<void> {
  const newChatBtn = page.locator('.parallx-chat-title-action--new');
  if (await newChatBtn.isVisible().catch(() => false)) {
    await newChatBtn.click();
    await page.waitForTimeout(500);
  }
}

async function sendChatMessage(page: Page, message: string): Promise<void> {
  const textarea = page.locator('.parallx-chat-input-textarea');
  await textarea.waitFor({ state: 'visible', timeout: 5_000 });
  await textarea.click({ force: true });
  await textarea.fill(message);
  await page.waitForTimeout(100);
  await page.keyboard.press('Enter');
}

async function waitForAssistantResponse(page: Page, timeout = 15_000): Promise<string> {
  const msgBody = page.locator('.parallx-chat-message--assistant .parallx-chat-message-body');
  await msgBody.last().waitFor({ state: 'visible', timeout });
  await page.waitForFunction(
    () => !document.querySelector('.parallx-chat-streaming-cursor'),
    { timeout },
  ).catch(() => {});
  return (await msgBody.last().textContent()) || '';
}

async function waitForNextAssistantResponse(page: Page, previousAssistantCount: number, timeout = 15_000): Promise<string> {
  await page.waitForFunction(
    (previousCount) => document.querySelectorAll('.parallx-chat-message--assistant').length > previousCount,
    previousAssistantCount,
    { timeout },
  );
  return waitForAssistantResponse(page, timeout);
}

async function interceptOllama(
  page: Page,
  responder: (body: any) => string,
): Promise<{ chatRequests: any[] }> {
  const chatRequests: any[] = [];

  await page.unroute('**/api/chat').catch(() => {});
  await page.unroute('**/api/tags').catch(() => {});
  await page.unroute('**/api/version').catch(() => {});
  await page.unroute('**/api/show').catch(() => {});
  await page.unroute('**/api/ps').catch(() => {});

  await page.route('**/api/chat', async (route) => {
    let body: any = {};
    try {
      body = JSON.parse(route.request().postData() || '{}');
      chatRequests.push(body);
    } catch {
      chatRequests.push(body);
    }

    const responseText = responder(body);
    const lines = [
      JSON.stringify({ message: { role: 'assistant', content: responseText }, done: false }),
      JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 100, eval_count: 50, eval_duration: 1_000_000_000 }),
    ];

    await route.fulfill({
      status: 200,
      contentType: 'application/x-ndjson',
      body: lines.join('\n') + '\n',
    });
  });

  await page.route('**/api/tags', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        models: [{
          name: MOCK_CHAT_MODEL,
          model: MOCK_CHAT_MODEL,
          modified_at: '2026-01-01T00:00:00Z',
          size: 1_000_000_000,
          digest: 'abc123',
          details: { family: MOCK_CHAT_FAMILY, parameter_size: '20B', quantization_level: 'Q4_K_M' },
        }],
      }),
    });
  });

  await page.route('**/api/version', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ version: '0.5.0' }),
    });
  });

  await page.route('**/api/show', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ model_info: { 'mock.context_length': 32768 } }),
    });
  });

  await page.route('**/api/ps', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ models: [] }),
    });
  });

  return { chatRequests };
}

test.describe('AIR Product Behavior', () => {
  const PAGE_CONTENT = 'Claim reports must be filed within 72 hours, and photos should be captured before moving the vehicle.';

  test('mixed conversational, grounded, and social turns stay mode-balanced', async ({ window, electronApp, workspacePath }) => {
    await setupCanvasPage(window, electronApp, workspacePath);
    await setContent(window, [
      { type: 'paragraph', content: [{ type: 'text', text: PAGE_CONTENT }] },
    ]);
    await window.waitForTimeout(2_000);

    const { chatRequests } = await interceptOllama(window, (body) => {
      const userMsg = [...(body.messages ?? [])].reverse().find((message: any) => message.role === 'user');
      const content = typeof userMsg?.content === 'string' ? userMsg.content : '';
      if (content === 'hello') {
        return 'Hey there. I am ready to help.';
      }
      if (content.includes(PAGE_CONTENT)) {
        return 'The current page says claim reports must be filed within 72 hours, and photos should be captured before moving the vehicle.';
      }
      if (content === 'thanks') {
        return 'You are welcome.';
      }
      return 'I can help with that.';
    });

    await openChatPanel(window);
    await startNewChatSession(window);

    let assistantCount = await window.locator('.parallx-chat-message--assistant').count();
    await sendChatMessage(window, 'hello');
    const greeting = await waitForNextAssistantResponse(window, assistantCount);
    expect(greeting).toContain('ready to help');

    assistantCount = await window.locator('.parallx-chat-message--assistant').count();
    await sendChatMessage(window, 'What does my current page say about filing deadlines and photos?');
    const grounded = await waitForNextAssistantResponse(window, assistantCount);
    expect(grounded).toContain('72 hours');
    expect(grounded).toContain('photos');

    assistantCount = await window.locator('.parallx-chat-message--assistant').count();
    await sendChatMessage(window, 'thanks');
    const followUp = await waitForNextAssistantResponse(window, assistantCount);
    expect(followUp).toContain('welcome');

    expect(chatRequests.length).toBeGreaterThanOrEqual(3);

    const firstReq = chatRequests[0];
  const firstUser = [...firstReq.messages].reverse().find((message: any) => message.role === 'user');
    expect(firstUser.content).toBe('hello');
    expect(firstUser.content).not.toContain('[Retrieved Context]');
    expect(firstUser.content).not.toContain('Currently open page');
    expect(firstReq.tools ?? []).toHaveLength(0);

    const secondReq = chatRequests[1];
  const secondUser = [...secondReq.messages].reverse().find((message: any) => message.role === 'user');
    expect(secondUser.content).toContain(PAGE_CONTENT);
    expect(secondUser.content).toContain('Currently open page');
    expect(secondUser.content).not.toContain('[Retrieved Context]');
    expect(Array.isArray(secondReq.tools)).toBe(true);
    expect(secondReq.tools.length).toBeGreaterThan(0);

    const thirdReq = chatRequests[2];
  const thirdUser = [...thirdReq.messages].reverse().find((message: any) => message.role === 'user');
    expect(thirdUser.content).toBe('thanks');
    expect(thirdUser.content).not.toContain('[Retrieved Context]');
    expect(thirdUser.content).not.toContain('Currently open page');
    expect(thirdReq.tools ?? []).toHaveLength(0);
  });
});
