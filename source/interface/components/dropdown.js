// The hidden select is the form value. The visible menu is rendered inside Sense.
class SenseDropdown extends HTMLElement {
  cleanup = () => {};
  disconnectedCallback() {
    this.cleanup();
  }
  connectedCallback() {
    const field = this.querySelector('select');
    if (!field || this.querySelector('button')) return;
    const select = field;
    select.hidden = true;
    const trigger = document.createElement('button');
    const list = document.createElement('div');
    const label = this.querySelector('label');
    trigger.type = 'button';
    trigger.id = select.id;
    select.removeAttribute('id');
    trigger.setAttribute('role', 'combobox');
    const name = label?.textContent || select.getAttribute('aria-label') || '';
    trigger.setAttribute('aria-label', name);
    trigger.setAttribute('aria-expanded', 'false');
    trigger.disabled = select.disabled;
    list.id = trigger.id + '-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', name);
    trigger.setAttribute('aria-controls', list.id);
    const caption = document.createElement('span');
    caption.className = 'clip';
    trigger.append(caption);
    this.append(trigger);
    const options = Array.from(select.options).filter((option) => !option.disabled);
    const items = options.map((option, i) => {
      const item = document.createElement('div');
      item.id = `${list.id}-${i}`;
      item.setAttribute('role', 'option');
      item.textContent = option.label;
      item.onpointermove = () => highlight(i);
      item.onclick = () => choose(i);
      list.append(item);
      return item;
    });
    let active = -1;
    function sync() {
      caption.textContent = select.selectedOptions[0]?.label ?? '';
      items.forEach((item, i) => item.setAttribute('aria-selected', String(options[i].selected)));
    }
    queueMicrotask(sync);
    select.addEventListener('change', sync);
    function highlight(i) {
      items[active]?.classList.remove('active');
      active = Math.max(0, Math.min(i, items.length - 1));
      items[active].classList.add('active');
      trigger.setAttribute('aria-activedescendant', items[active].id);
    }
    function choose(i) {
      close();
      trigger.focus();
      if (options[i].selected) return;
      options[i].selected = true;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    let events = new AbortController();
    function close() {
      events.abort();
      list.remove();
      trigger.setAttribute('aria-expanded', 'false');
      trigger.removeAttribute('aria-activedescendant');
    }
    this.cleanup = close;
    function open() {
      const settings = trigger.closest('#settings');
      if (!settings || !items.length) return;
      const r = trigger.getBoundingClientRect();
      const above = r.top > innerHeight - r.bottom && innerHeight - r.bottom < 260;
      const height = Math.min(260, (above ? r.top : innerHeight - r.bottom) - 16);
      list.style.cssText = `width:${r.width}px;left:${r.left}px;max-height:${height}px;${above ? 'bottom' : 'top'}:${(above ? innerHeight - r.top : r.bottom) + 6}px`;
      settings.append(list);
      trigger.setAttribute('aria-expanded', 'true');
      highlight(options.findIndex((option) => option.selected));
      items[active].scrollIntoView({ block: 'nearest' });
      events = new AbortController();
      const { signal } = events;
      document.addEventListener(
        'pointerdown',
        (e) => {
          if (e.target instanceof Node && !trigger.contains(e.target) && !list.contains(e.target)) close();
        },
        { capture: true, signal }
      );
      settings.addEventListener('close', close, { signal });
      settings.addEventListener(
        'cancel',
        (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          close();
        },
        { capture: true, signal }
      );
      settings.addEventListener(
        'scroll',
        (e) => {
          if (e.target !== list) close();
        },
        { capture: true, signal }
      );
      window.addEventListener('resize', close, { signal });
    }
    trigger.onclick = () => (list.isConnected ? close() : open());
    trigger.onkeydown = (e) => {
      if (e.key === 'Tab') return close();
      if (e.key === 'Escape' && list.isConnected) close();
      else if (e.key === 'Enter' || e.key === ' ') list.isConnected ? choose(active) : open();
      else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        const expanded = list.isConnected;
        if (!expanded) open();
        if (e.key === 'Home') highlight(0);
        else if (e.key === 'End') highlight(items.length - 1);
        else if (expanded) highlight(active + (e.key === 'ArrowDown' ? 1 : -1));
        items[active]?.scrollIntoView({ block: 'nearest' });
      } else return;
      e.preventDefault();
    };
  }
}
customElements.define('sense-dropdown', SenseDropdown);
