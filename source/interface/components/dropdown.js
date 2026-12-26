// The select owns the form value; the button and listbox handle all interaction.
class SenseDropdown extends HTMLElement {
  connectedCallback() {
    const control = this.querySelector('select');
    const label = this.querySelector('label');
    if (!control?.options.length || control.hidden || !label) return;
    const select = control;
    if (!('popover' in HTMLElement.prototype) || !CSS.supports('position-area: bottom')) return;
    const trigger = document.createElement('button');
    const list = document.createElement('div');
    trigger.type = 'button';
    trigger.id = select.id;
    select.removeAttribute('id');
    select.hidden = true;
    label.id = `${trigger.id}-label`;
    list.id = `${trigger.id}-list`;
    list.popover = 'auto';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-labelledby', label.id);
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-labelledby', label.id);
    trigger.setAttribute('aria-controls', list.id);
    trigger.setAttribute('aria-expanded', 'false');
    trigger.popoverTargetElement = list;
    this.append(trigger, list);

    const items = Array.from(select.options, (option, index) => {
      const item = document.createElement('div');
      item.id = `${list.id}-${index}`;
      item.setAttribute('role', 'option');
      item.textContent = option.label;
      item.addEventListener('pointermove', () => highlight(index));
      item.addEventListener('click', () => choose(index));
      list.append(item);
      return item;
    });
    let active = -1;
    function sync() {
      trigger.textContent = select.selectedOptions[0]?.label ?? '';
      items.forEach((item, i) => item.setAttribute('aria-selected', String(i === select.selectedIndex)));
    }
    function highlight(index) {
      items[active]?.classList.remove('active');
      active = Math.max(0, Math.min(index, items.length - 1));
      items[active].classList.add('active');
      trigger.setAttribute('aria-activedescendant', items[active].id);
    }
    function choose(index) {
      list.hidePopover();
      trigger.focus();
      if (select.selectedIndex === index) return;
      select.selectedIndex = index;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    // Provider edits populate the form immediately after inserting the controls.
    queueMicrotask(sync);
    select.addEventListener('change', sync);
    list.addEventListener('beforetoggle', event => {
      const opening = event.newState === 'open';
      trigger.setAttribute('aria-expanded', String(opening));
      if (opening) highlight(select.selectedIndex);
      else trigger.removeAttribute('aria-activedescendant');
    });
    trigger.addEventListener('keydown', event => {
      const open = list.matches(':popover-open');
      const key = event.key;
      if (key === 'Tab') {
        if (open) list.hidePopover();
        return;
      }
      if (key === 'Escape' && open) list.hidePopover();
      else if (key === 'Enter' || key === ' ') {
        if (open) choose(active);
        else trigger.click();
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
        if (!open) trigger.click();
        if (key === 'Home') highlight(0);
        else if (key === 'End') highlight(items.length - 1);
        else if (open) highlight(active + (key === 'ArrowDown' ? 1 : -1));
        items[active].scrollIntoView({ block: 'nearest' });
      } else return;
      event.preventDefault();
    });
  }
}

customElements.define('sense-dropdown', SenseDropdown);
