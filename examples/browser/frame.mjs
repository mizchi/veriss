import {applySkeleton, observeLayoutShifts} from './runtime.mjs';
import {unpackSkeleton} from './skeleton-unpack.mjs';

const outlet = document.querySelector('main');
const monitor = observeLayoutShifts();
window.routeExample = {
  prepare(reserve, packed) {
    const loading = reserve ? applySkeleton(outlet, unpackSkeleton(packed)) : null;
    document.body.append(document.querySelector('#footer').content.cloneNode(true));
    const footer = document.querySelector('footer');
    const before = footer.getBoundingClientRect().top;
    return {
      commit() {
        const fragment = document.querySelector('#content').content.cloneNode(true);
        if (loading) loading.replace(fragment);
        else outlet.replaceChildren(fragment);
      },
      result() {
        const movement = footer.getBoundingClientRect().top - before;
        let budget = '未対応';
        if (monitor.supported) {
          try {
            monitor.assertBudget(0);
            budget = '合格';
          } catch (error) {
            if (!error.cause?.sources) throw error;
            const selectors = error.cause.sources.map(source => source.selector).filter(Boolean);
            budget = '超過 · ' + (selectors.join(', ') || '対象要素の情報なし');
          }
        }
        monitor.disconnect();
        return {movement, cls: monitor.cls, budget};
      },
    };
  },
};
