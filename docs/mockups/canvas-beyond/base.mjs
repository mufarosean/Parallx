// base.mjs — boots the real app hidden with a study page open; draw.mjs puts each option into it.
import path from 'node:path';
import { boot } from '../../../tests/probes/mockup-app.mjs';
export const BODY = String.raw`The chain ladder gives a best estimate of the reserve. It says nothing about how wrong that estimate might be. Mack shows how to measure it without assuming a distribution for the losses.

## What he assumes

- Expected losses in the next period are a multiple of the losses so far
- Accident years are independent of each other
- The variance in the next period is proportional to the losses so far

## The standard error

The variance of each development factor comes from the triangle itself:

$$
\hat{\sigma}_k^2 = \frac{1}{n-k-1}\sum_{i=1}^{n-k} C_{i,k}\left(\frac{C_{i,k+1}}{C_{i,k}} - \hat{f}_k\right)^2
$$

| Year | Paid to date | Reserve | Standard error |
|---|---|---|---|
| 2022 | 5,340 | 95 | 80% |
| 2023 | 4,909 | 470 | 26% |
| 2024 | 4,588 | 710 | 19% |

The first years carry little reserve and a large relative error. The later years are the ones that decide the total.`;
export async function open(root, size = { width: 1180, height: 1000 }) {
  const k = await boot(path.resolve(root), { args: ['--force-device-scale-factor=2'] });
  const { app, page, wait } = k;
  await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].setSize(s.width, s.height), size);
  const id = await page.evaluate(async (md) => {
    const t = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
    const r = await t.invokeTool('canvas_create_page', { title: 'Mack (1994)', markdown: md }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
    return /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(r.content)?.[0];
  }, BODY);
  await k.run('canvas.openPage', id); await wait(2500);
  return { ...k, id };
}
