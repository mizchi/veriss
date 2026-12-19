// Runs a width plan (veriss/widths) in a browser: at each width the page is set up again by the caller, so an app
// whose DOM at start-up depends on the width, or a state reached by actions after load, is measured as it would be at
// that width. Each observation is kept beside the static prediction it tests; the report itself is not changed.
export {witnessWidths} from 'veriss/widths';

/** See index.d.mts. */
export async function testWidths(page, plan, {setup, measure, height} = {}) {
  if (typeof setup !== 'function' || typeof measure !== 'function') throw new TypeError('testWidths needs a setup and a measure function');
  if (plan.height !== undefined && height !== undefined && height !== plan.height)
    throw new RangeError(`The plan was made for the height ${plan.height}, not ${height}: make the plan with witnessWidths(report, {height})`);
  const viewportHeight = plan.height ?? height ?? page.viewportSize()?.height;
  if (!Number.isSafeInteger(viewportHeight)) throw new TypeError('testWidths needs a viewport height (the plan\'s, options.height or the page\'s)');
  const runs = [];
  for (const {width, predicted, reasons} of plan.widths) {
    const at = {width, height: viewportHeight, predicted, reasons};
    let observed;
    try {
      await page.setViewportSize({width, height: viewportHeight});
      await setup(page, at);
      observed = observation(await measure(page, at));
    } catch (error) {
      observed = {error: error?.message ?? String(error)};
    }
    // Only a definite prediction and a definite observation are compared: an Unknown is neither agreement nor not.
    const agrees = predicted === 'unknown' || observed.error !== undefined ? null : (predicted === 'violated') === observed.violated;
    runs.push({width, height: viewportHeight, predicted, reasons, observed, agrees});
  }
  const mismatches = runs.filter(r => r.agrees === false);
  return {height: viewportHeight, status: mismatches.length ? 'mismatch' : runs.some(r => r.agrees === null) ? 'incomplete' : 'consistent',
    runs, mismatches, exact: plan.exact};
}

function observation(value) {
  if (typeof value === 'boolean') return {violated: value};
  if (value && typeof value === 'object' && typeof value.violated === 'boolean') return value;
  throw new TypeError('measure must return a boolean or an object with a boolean violated');
}
