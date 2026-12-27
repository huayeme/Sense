  // All state lives in this document.
  function secretField(label, showLabel = true, placeholder = '') {
    const password = ui.createPasswordInput({
      placeholder,
      showLabel: '显示 ' + label,
      hideLabel: '隐藏 ' + label,
    });
    const control = password.input;
    control.autocomplete = 'off';
    return { ...ui.createField(password.root, { label, showLabel }), control, value: () => control.value.trim() };
  }

  function singleField(label, placeholder = label) {
    const control = Object.assign(input(placeholder), { autocomplete: 'off', ariaLabel: label });
    return { ...ui.createField(control), control, value: () => control.value.trim() };
  }

  function credentialLabel(p) {
    if (p.custom) return p.auth;
    if (['amazon-bedrock', 'google-vertex'].includes(p.id)) return '云凭据';
    return ['github-copilot', 'huggingface'].includes(p.id) ? '访问令牌' : 'API Key';
  }

  function loginMethods(p) {
    return p.custom ? p.auth : p.supports.map(mode => (mode === 'oauth' ? '账号登录' : credentialLabel(p))).join(' / ');
  }

  function openConnection(p) {
    const position = details.querySelector('.model-list')?.scrollTop || 0;
    const flow = box('connection-flow');
    const keyName = credentialLabel(p);
    const hasOAuth = p.supports.includes('oauth');
    const hasKey = p.supports.includes('apikey');
    const accountLabel = ({
      openai: 'ChatGPT',
      'openai-codex': 'ChatGPT',
      anthropic: 'Claude',
      'google-ai-ultra': 'Google',
      'github-copilot': 'GitHub',
      'kimi-coding': 'Kimi Code',
      meta: 'Meta',
      openrouter: 'OpenRouter',
      radius: 'Radius',
      xai: 'SuperGrok / X Premium',
    })[p.id] || p.name;
    const verifyHost = ({
      'openai-codex': 'auth.openai.com/codex/device',
      'github-copilot': 'github.com/login/device',
      'kimi-coding': 'auth.kimi.com',
      meta: 'auth.meta.com',
      radius: 'radius.pi.dev/device',
      xai: 'auth.x.ai',
    })[p.id] || p.name;
    const browserHost = ({
      openai: 'auth.openai.com',
      'openai-codex': 'auth.openai.com',
      anthropic: 'claude.ai',
      'google-ai-ultra': 'accounts.google.com',
      openrouter: 'openrouter.ai',
      radius: 'radius.pi.dev',
    })[p.id] || verifyHost;

    let timer;
    let countdown;
    function stop() {
      clearTimeout(timer);
      clearInterval(countdown);
    }
    cancelLogin = () => {
      stop();
      cancelLogin = undefined;
    };

    function finish() {
      stop();
      renderDetail();
      const list = details.querySelector('.model-list');
      if (list) list.scrollTop = position;
      (compact.clientWidth ? compact : details).querySelector('button,input')?.focus({ preventScroll: true });
    }

    function leave() {
      stop();
      renderDetail();
      backToProviders();
    }

    function bindEnter(entry, submit, next) {
      entry.control.onkeydown = event => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        if (next) next.control.focus();
        else submit.click();
      };
    }

    function choiceButton(glyph, title, onClick, featured = false) {
      const btn = el('button', featured ? 'login-choice featured' : 'login-choice');
      btn.type = 'button';
      btn.append(
        ui.iconEl(glyph, 'login-choice-lead'),
        el('span', 'login-choice-title', title),
        ui.iconEl('chevronRight', 'login-choice-arrow'),
      );
      btn.onclick = onClick;
      return btn;
    }

    function complete(method, triggerButton) {
      stop();
      triggerButton?.setLoading?.(true);
      flow.querySelectorAll('input,button').forEach(control => { control.disabled = true; });
      timer = setTimeout(() => {
        p.connection = method;
        changed();
        revealProvider();
        finish();
        toast('已连接 · ' + p.name, 'success');
      }, 650);
    }

    function disconnect() {
      const oauth = p.connection === '账号授权';
      const impact = p.models.includes(preferred) ? '默认模型将暂不可用。' : '';
      const removal = p.custom
        ? '密钥与请求头将被移除。'
        : oauth
          ? '仅移除本机凭据，服务商侧授权不受影响。'
          : '仅移除本机凭据。';
      ui.openConfirmDialog({
        title: '断开与 ' + p.name + ' 的连接？',
        description: removal + '模型设置将保留。' + impact,
        onConfirm() {
          p.connection = '';
          if (p.custom) p.headers = [];
          if (p.models.includes(picked)) picked = undefined;
          query = '';
          filter = '全部模型';
          changed();
          revealProvider();
          finish();
          toast('已断开 · ' + p.name);
        },
      });
    }

    function renderStage(contentNodes, onBack) {
      stop();
      const wasActive = details.contains(document.activeElement) || compact.contains(document.activeElement);
      const backFn = onBack || leave;
      const backLabel = onBack === showManagement ? '返回连接管理' : onBack ? '上一步' : '返回服务商列表';
      compact.replaceChildren(
        icon('arrowLeft', { label: backLabel, onClick: backFn }),
        ui.providerIcon(p.id),
        box('provider-name', el('h3', 't-heading', p.name)),
      );

      const topbar = box('login-stage-nav');
      if (onBack) {
        topbar.append(icon('arrowLeft', { label: backLabel, onClick: onBack }));
      }
      const brand = box('login-brand',
        ui.providerIcon(p.id, 'login-brand-icon'),
        el('h3', 't-title', p.name),
      );
      const stage = box('login-stage', brand, ...contentNodes);
      flow.className = 'connection-flow is-stage';
      flow.replaceChildren(topbar, stage);
      details.replaceChildren(flow);
      flow.scrollTop = 0;
      flow.onkeydown = event => {
        if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) {
          if (onBack) onBack();
          else if (compact.clientWidth) leave();
        }
      };
      if (wasActive) stage.querySelector('input,button')?.focus({ preventScroll: true });
    }

    function renderPanel(contentNode, onBack) {
      stop();
      const wasActive = details.contains(document.activeElement) || compact.contains(document.activeElement);
      const backFn = onBack || finish;
      compact.replaceChildren(
        icon('arrowLeft', { label: '返回模型管理', onClick: backFn }),
        ui.providerIcon(p.id),
        box('provider-name', el('h3', 't-heading', p.name), caption(status(p))),
      );

      const badge = box('ui-status', el('span', 'ui-dot'), status(p));
      const heading = box('provider-heading connection-heading',
        icon('arrowLeft', { label: '返回模型管理', onClick: backFn }),
        ui.providerIcon(p.id),
        el('h3', 't-heading', p.name),
        badge,
      );
      const header = box('provider-between provider-overview connection-panel-header', heading);
      flow.className = 'connection-flow is-panel';
      flow.replaceChildren(contentNode);
      details.replaceChildren(header, flow);
      flow.scrollTop = 0;
      flow.onkeydown = event => {
        if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) backFn();
      };
      if (wasActive) flow.querySelector('input,button')?.focus({ preventScroll: true });
    }

    // ── Credential / Cloud Steps ───────────────────────────────────────────
    function showKeyForm(methodName, secret, extraFields, onBack, submitLabel = p.connection ? '保存' : '连接') {
      const total = (secret ? 1 : 0) + extraFields.length;
      const multi = total > 1;
      const entries = extraFields.map(label => (multi ? field(label) : singleField(label)));
      if (secret) entries.unshift(secretField(methodName, multi, multi ? '' : methodName));
      const submit = button(submitLabel, {
        variant: 'primary',
        onClick() {
          const missing = entries.find(entry => !entry.value());
          if (missing) return missing.fail('此项为必填项');
          if (secret && (/^[!$]|\s/.test(entries[0].value()) || entries[0].value() === 'error')) {
            return entries[0].fail('凭据格式无效');
          }
          complete(methodName, submit);
        },
      });
      submit.classList.add('login-submit');
      entries.forEach((entry, i) => bindEnter(entry, submit, entries[i + 1]));
      renderStage([box('login-form', ...entries.map(entry => entry.root), submit)], onBack);
    }

    function showCloudChoice(onBack, submitLabel = p.connection ? '保存' : '连接') {
      const again = () => showCloudChoice(onBack, submitLabel);
      const choices = p.id === 'amazon-bedrock'
        ? [
            choiceButton('key', 'Bearer Token', () => showKeyForm('Bearer Token', true, [], again, submitLabel), true),
            choiceButton('user', 'AWS Profile', () => showKeyForm('AWS Profile', false, ['配置名称'], again, submitLabel)),
            choiceButton('link', '现有 AWS 凭据链', event => complete('现有 AWS 凭据链', event.currentTarget)),
          ]
        : [
            choiceButton('key', 'Google Cloud API Key', () => showKeyForm('Google Cloud API Key', true, [], again, submitLabel), true),
            choiceButton('user', '应用默认凭据', () => showKeyForm('应用默认凭据', false, ['项目 ID', '区域'], again, submitLabel)),
            choiceButton('file', '服务账号文件', () => showKeyForm('服务账号文件', false, ['项目 ID', '区域', '凭据文件路径'], again, submitLabel)),
          ];
      renderStage([box('login-choices', ...choices)], onBack);
    }

    function startCredentials(onBack, submitLabel = p.connection ? '保存' : '连接') {
      if (keyName === '云凭据') return showCloudChoice(onBack, submitLabel);
      const extra = [];
      if (p.id.startsWith('cloudflare-')) extra.push('账号 ID');
      if (p.id === 'cloudflare-ai-gateway') extra.push('网关 ID');
      const label = ({ google: 'Gemini API Key', azure: 'Azure OpenAI API Key' })[p.id] || keyName;
      showKeyForm(label, true, extra, onBack, submitLabel);
    }

    // ── OAuth Steps ────────────────────────────────────────────────────────
    function showBrowserAuth(onBack, directWaiting = false) {
      function showReady() {
        const startBtn = button('使用 ' + accountLabel + ' 登录', {
          variant: 'primary',
          icon: 'externalLink',
          onClick: () => showWaiting(showReady),
        });
        startBtn.classList.add('login-submit');
        const nodes = [startBtn];
        if (p.id === 'google-ai-ultra') {
          const terms = el('a', 'login-terms', 'Google 未付费服务条款');
          terms.href = 'https://ai.google.dev/gemini-api/terms#unpaid-services';
          terms.target = '_blank';
          terms.rel = 'noopener noreferrer';
          nodes.push(box('login-note t-caption', terms));
        }
        renderStage([box('login-form', ...nodes)], onBack);
      }

      function showWaiting(backTarget) {
        const authUrl = 'https://' + browserHost + '/oauth/authorize?client_id=' + p.id + '&state=' + crypto.randomUUID().slice(0, 8);
        const statusLine = box('login-waiting-status', ui.createSpinner(), el('span', 't-body', '等待授权'));
        const actionPair = box('login-action-pair',
          ui.createCopyButton(() => authUrl, { label: '复制链接', textButton: true }),
          button('打开授权页', {
            variant: 'primary',
            icon: 'externalLink',
            onClick: event => complete('账号授权', event.currentTarget),
          }),
        );
        const callbackInput = singleField('回调地址或授权码');
        const submitCallback = button('提交', {
          onClick() {
            const val = callbackInput.value();
            if (!val) return callbackInput.fail('此项为必填项');
            if (val.length < 6) return callbackInput.fail('格式无效');
            complete('账号授权', submitCallback);
          },
        });
        bindEnter(callbackInput, submitCallback);
        renderStage([box('login-form',
          statusLine,
          actionPair,
          el('hr', 'connection-divider'),
          box('connection-callback-row', callbackInput.root, submitCallback),
        )], backTarget);
      }

      if (directWaiting && p.id !== 'google-ai-ultra') showWaiting(onBack);
      else showReady();
    }

    function showCopyCodeAuth(onBack) {
      const authUrl = 'https://claude.ai/oauth/authorize?response_type=code&state=' + crypto.randomUUID().slice(0, 8);
      const actionPair = box('login-action-pair',
        button('打开授权页', { icon: 'externalLink', onClick: () => toast('已打开授权页') }),
        ui.createCopyButton(() => authUrl, { label: '复制链接', textButton: true }),
      );
      const codeEntry = secretField('授权码', false, '授权码');
      const submitBtn = button('提交', {
        variant: 'primary',
        onClick() {
          const val = codeEntry.value();
          if (!val) return codeEntry.fail('此项为必填项');
          if (val.length < 6) return codeEntry.fail('授权码无效');
          complete('账号授权', submitBtn);
        },
      });
      submitBtn.classList.add('login-submit');
      bindEnter(codeEntry, submitBtn);
      renderStage([box('login-form', actionPair, codeEntry.root, submitBtn)], onBack);
    }

    function showDeviceAuth(onBack, enterpriseDomain = '') {
      const raw = crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
      const code = raw.slice(0, 4) + '-' + raw.slice(4);
      const targetHost = enterpriseDomain ? enterpriseDomain + '/login/device' : verifyHost;
      const durationSec = ['openai-codex', 'kimi-coding'].includes(p.id) ? 900 : 600;
      let remain = durationSec;
      const remainText = el('span', 't-caption', Math.floor(remain / 60) + ':00');
      const codeBox = box('login-code-panel',
        box('login-code-head', el('span', 't-caption', targetHost), remainText),
        box('login-code-value-row',
          el('strong', 'login-code-value', code),
          ui.createCopyButton(() => code, { label: '复制设备码' }),
        ),
      );
      const waiting = box('login-waiting-status', ui.createSpinner(), el('span', 't-caption', '等待验证'));
      const openVerify = button('打开验证页', {
        variant: 'primary',
        icon: 'externalLink',
        onClick: () => complete('账号授权', openVerify),
      });
      openVerify.classList.add('login-submit');
      renderStage([box('login-form', codeBox, waiting, openVerify)], onBack);
      countdown = setInterval(() => {
        remain -= 1;
        if (remain <= 0) {
          stop();
          const err = ui.createStatus('设备码已过期', true);
          err.prepend(ui.iconEl('alert'));
          const retryBtn = button('重新获取', { variant: 'primary', icon: 'refresh', onClick: () => showDeviceAuth(onBack, enterpriseDomain) });
          retryBtn.classList.add('login-submit');
          renderStage([box('login-form', err, retryBtn)], onBack);
          return;
        }
        const mins = Math.floor(remain / 60);
        const secs = String(remain % 60).padStart(2, '0');
        remainText.textContent = mins + ':' + secs;
      }, 1000);
    }

    function showCopilotDomain(onBack) {
      const domain = singleField('GitHub Enterprise 域名（选填）');
      const nextBtn = button('获取设备码', {
        variant: 'primary',
        onClick() {
          const raw = domain.value();
          const cleaned = raw.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
          if (raw && !/^[\w-]+(\.[\w-]+)+$/.test(cleaned)) return domain.fail('域名格式不正确');
          showDeviceAuth(() => showCopilotDomain(onBack), cleaned);
        },
      });
      nextBtn.classList.add('login-submit');
      bindEnter(domain, nextBtn);
      renderStage([box('login-form', domain.root, nextBtn)], onBack);
    }

    function startOAuth(onBack) {
      const again = () => startOAuth(onBack);
      if (p.id === 'anthropic') {
        return renderStage([box('login-choices',
          choiceButton('globe', '浏览器登录', () => showBrowserAuth(again, true), true),
          choiceButton('code', '授权码登录', () => showCopyCodeAuth(again)),
        )], onBack);
      }
      if (['openai-codex', 'radius'].includes(p.id)) {
        return renderStage([box('login-choices',
          choiceButton('globe', '浏览器登录', () => showBrowserAuth(again, true), true),
          choiceButton('monitor', '设备码登录', () => showDeviceAuth(again)),
        )], onBack);
      }
      if (p.id === 'github-copilot') return showCopilotDomain(onBack);
      if (['kimi-coding', 'meta', 'xai'].includes(p.id)) return showDeviceAuth(onBack);
      return showBrowserAuth(onBack, !!onBack);
    }

    // ── Level 1 Entry (Unconnected) ────────────────────────────────────────
    function showConnect() {
      if (p.custom) {
        const reconnectBtn = button('重新连接', { variant: 'primary', onClick: () => editProvider(p, true) });
        reconnectBtn.classList.add('login-submit');
        renderStage([box('login-form',
          el('p', 't-caption login-note', [p.protocol, p.endpoint].filter(Boolean).join(' · ')),
          reconnectBtn,
        )]);
        return;
      }

      if (hasOAuth && hasKey) {
        const accountText = p.id === 'anthropic' ? '使用 Claude 账号登录' : '使用 ' + accountLabel + ' 登录';
        const keyText = keyName === 'API Key' ? '使用 API Key 连接' : '使用' + keyName + '连接';
        renderStage([box('login-choices',
          choiceButton('user', accountText, () => startOAuth(showConnect), true),
          choiceButton('key', keyText, () => startCredentials(showConnect)),
        )]);
        return;
      }

      if (hasOAuth) startOAuth(null);
      else startCredentials(null);
    }

    // ── Connected Management ───────────────────────────────────────────────
    function showManagement() {
      const isOAuth = p.connection === '账号授权';
      const rows = [
        row('凭据来源', el('span', 't-value', p.custom ? '自定义配置' : '本机凭据')),
      ];
      if (p.custom) {
        rows.push(
          row('接口协议', el('span', 't-value', p.protocol || '—')),
          row('接口地址', el('span', 't-value', p.endpoint || '—')),
        );
      }

      const updateLabel = p.custom
        ? '编辑配置'
        : isOAuth
          ? '重新授权'
          : keyName === 'API Key'
            ? '更换 API Key'
            : '更换' + keyName;
      const updateBtn = button(updateLabel, {
        icon: p.custom ? 'edit' : isOAuth ? 'refresh' : 'key',
        onClick() {
          if (p.custom) {
            finish();
            editProvider(p);
          } else if (isOAuth) {
            startOAuth(showManagement);
          } else {
            startCredentials(showManagement, '保存');
          }
        },
      });
      rows.push(row(p.custom ? '服务商配置' : isOAuth ? '账号授权' : keyName, updateBtn));

      if (!p.custom && hasOAuth && hasKey) {
        const switchToOAuth = !isOAuth;
        rows.push(row('认证方式', button(switchToOAuth ? '切换为账号登录' : '切换为 ' + keyName, {
          onClick: () => (switchToOAuth ? startOAuth(showManagement) : startCredentials(showManagement, '保存')),
        })));
      }

      rows.push(row('连接', button('断开连接', {
        icon: 'logout',
        variant: 'destructive',
        onClick: disconnect,
      })));

      const list = box('connection-settings-list', ...rows);
      renderPanel(list, finish);
    }

    if (p.connection) showManagement();
    else showConnect();
  }
