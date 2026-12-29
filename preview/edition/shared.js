// Keep drafts, caret, attachments and focus intact when the viewport changes.
function editionComposer(options) {
  const composer=createComposer({...options,mobile:false});
  const input=composer.root.querySelector('.ui-message-input');
  const handleKey=input.onkeydown;
  input.onkeydown=event=>{ if (!compactScreen.matches) handleKey(event); };
  options.attachments.addButton.classList.add('attach-button');
  composer.root.querySelector('.ui-thinking-btn').prepend(ui.iconEl('brain','thinking-mark'));
  return composer;
}

// Keep the original disclosure and appearance controls; present tool output in reading order.
function decorateTools(nodes,details=[]) {
  const symbols={done:'checkCircle',failed:'alert',stopped:'stop'};
  details.forEach((part,index)=>{
    if(part.role!=='tool') return;
    const panel=nodes[index];
    const head=panel.querySelector('summary');
    const status=head.querySelector('.ui-details-meta');
    status.ariaLabel=status.title=status.textContent;
    status.setAttribute('role','img');
    status.dataset.status=part.status;
    status.replaceChildren(part.status==='running'?ui.createSpinner():ui.iconEl(symbols[part.status]));
    const file=part.args?.file;
    head.replaceChildren(ui.iconEl('fileText'),el('span','tool-name',({read:screenText.readFile,search:i18n.ui.search,edit:screenText.editFile,write:screenText.writeFile})[part.name]||part.name),
      el('span','tool-target',file||''),status,head.querySelector('.ui-details-chev'));
    if(file && part.name==='read' && Object.keys(part.args).length===1) {
      panel.querySelector('.ui-details-body').textContent=part.text;
    }
  });
}

// Keep the same input structure when the settings panel crosses the touch breakpoint.
function touchTargets(root){
  for(const control of root.querySelectorAll('input.ui-input:not(.ui-input-target > input)')) {
    const area=el('label','ui-input-target');
    const focused=document.activeElement===control;
    control.replaceWith(area);
    area.append(control);
    if(focused)control.focus({preventScroll:true});
  }
}

// Retain the shared overlay's focus trap, Escape handling and cancel-first focus.
function confirmAction(label,options){
  ui.openConfirmDialog(options);
  const panels=document.querySelectorAll('.ui-dialog[role=alertdialog]');
  const panel=panels[panels.length-1];
  panel.querySelector('.ui-dialog-actions .danger').setLabel(label);
  const symbol=ui.iconEl('alert','confirm-symbol');
  symbol.setAttribute('aria-hidden','true');
  panel.prepend(symbol);
}
function discardChanges(title){
  return new Promise(resolve=>confirmAction(screenText.discard,{
    title,onConfirm:()=>resolve(true),onCancel:()=>resolve(false),
  }));
}
