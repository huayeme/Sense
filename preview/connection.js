  // All state lives in this document.
  function secretField(label, showLabel = true, placeholder = '') {
    const password = ui.createPasswordInput({
      placeholder,
      showLabel: authText.show(label),
      hideLabel: authText.hide(label),
    });
    const control = password.input;
    control.autocomplete = 'off';
    return { ...ui.createField(password.root, { label, showLabel }), label, control, value: () => control.value.trim() };
  }

  function singleField(label, placeholder = label) {
    const control = Object.assign(input(placeholder), { autocomplete: 'off', ariaLabel: label });
    return { ...ui.createField(control), label, control, value: () => control.value.trim() };
  }

  function credentialLabel(p) {
    if (p.custom) return authLabels[p.auth];
    if (['amazon-bedrock', 'google-vertex'].includes(p.id)) return authText.cloud;
    return ['github-copilot', 'huggingface'].includes(p.id) ? authText.token : i18n.providers.apiKey;
  }

  function loginMethods(p) {
    return p.custom ? authLabels[p.auth] : p.supports.map(mode => (mode === 'oauth' ? authText.account : credentialLabel(p))).join(' / ');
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

    function complete(method, triggerButton) {
      stop();
      triggerButton?.setLoading?.(true);
      flow.querySelectorAll('input,button').forEach(control => { control.disabled = true; });
      timer = setTimeout(() => {
        p.connection = method;
        changed();
        revealProvider();
        finish();
      }, 650);
    }

    function disconnect() {
      const oauth = p.connection === 'oauth';
      const impact = p.models.includes(preferred) ? authText.defaultUnavailable : '';
      const removal = p.custom
        ? authText.removeSecrets
        : oauth
          ? authText.removeOAuth
          : authText.removeLocal;
      ui.openConfirmDialog({
        title: i18n.providers.disconnectTitle(p.name),
        description: removal + authText.retainModels + impact,
        onConfirm() {
          p.connection = '';
          if (p.custom) p.headers = [];
          if (p.models.includes(picked)) picked = undefined;
          query = '';
          filter = 'all';
          changed();
          revealProvider();
          finish();
        },
      });
    }

    function renderStage(contentNodes, onBack) {
      stop();
      const wasActive = details.contains(document.activeElement) || compact.contains(document.activeElement);
      const backFn = onBack || leave;
      const backLabel = onBack === showManagement ? authText.backManagement : onBack ? authText.previous : catalogText.backToProviders;
      compact.replaceChildren(
        icon('arrowLeft', { label: backLabel, onClick: backFn }),
        brandIcon(p.id, 'large'),
        box('provider-name', el('h3', 't-heading', p.name)),
      );

      const topbar = box('login-stage-nav');
      if (onBack) {
        topbar.append(icon('arrowLeft', { label: backLabel, onClick: onBack }));
      }
      const brand = box('login-brand',
        brandIcon(p.id, 'hero'),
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
        icon('arrowLeft', { label: authText.backModels, onClick: backFn }),
        brandIcon(p.id, 'large'),
        box('provider-name', el('h3', 't-heading', p.name), caption(status(p))),
      );

      const badge = statusBadge(status(p));
      const heading = box('provider-heading',
        icon('arrowLeft', { label: authText.backModels, onClick: backFn }),
        brandIcon(p.id, 'large'),
        el('h3', 't-heading', p.name),
        badge,
      );
      const header = box('provider-between provider-overview pv-ruled-head', heading);
      flow.className = 'connection-flow is-panel';
      flow.replaceChildren(contentNode);
      details.replaceChildren(header, flow);
      flow.scrollTop = 0;
      flow.onkeydown = event => {
        if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) backFn();
      };
      if (wasActive) flow.querySelector('input,button')?.focus({ preventScroll: true });
    }

    // Credential / Cloud Steps
    function showKeyForm(methodName, secret, extraFields, onBack, submitLabel = p.connection ? i18n.prompts.save : i18n.providers.connect) {
      const total = (secret ? 1 : 0) + extraFields.length;
      const multi = total > 1;
      const entries = extraFields.map(label => (multi ? field(label) : singleField(label)));
      if (secret) entries.unshift(secretField(methodName, multi, multi ? '' : methodName));
      const submit = button(submitLabel, {
        variant: 'primary',
        onClick() {
          const missing = entries.find(entry => !entry.value());
          if (missing) return missing.fail(authText.required(missing.label));
          if (secret) {
            const value = entries[0].value();
            if (/^[!$]/.test(value)) return entries[0].fail(authText.invalidPrefix);
            if (/\s/.test(value)) return entries[0].fail(authText.whitespace);
            if (value === 'error') return entries[0].fail(authText.invalid(methodName));
          }
          complete(methodName, submit);
        },
      });
      entries.forEach((entry, i) => bindEnter(entry, submit, entries[i + 1]));
      renderStage([box('login-form', ...entries.map(entry => entry.root), submit)], onBack);
    }

    function showCloudChoice(onBack, submitLabel = p.connection ? i18n.prompts.save : i18n.providers.connect) {
      const again = () => showCloudChoice(onBack, submitLabel);
      const choices = p.id === 'amazon-bedrock'
        ? [
            choiceButton('key', 'Bearer Token', () => showKeyForm('Bearer Token', true, [], again, submitLabel), true),
            choiceButton('user', 'AWS Profile', () => showKeyForm('AWS Profile', false, [authText.profile], again, submitLabel)),
            choiceButton('link', authText.awsChain, event => complete(authText.awsChain, event.currentTarget)),
          ]
        : [
            choiceButton('key', 'Google Cloud API Key', () => showKeyForm('Google Cloud API Key', true, [], again, submitLabel), true),
            choiceButton('user', authText.defaultCredentials, () => showKeyForm(authText.defaultCredentials, false, [authText.project, authText.region], again, submitLabel)),
            choiceButton('file', authText.serviceFile, () => showKeyForm(authText.serviceFile, false, [authText.project, authText.region, authText.filePath], again, submitLabel)),
          ];
      renderStage([box('login-choices', ...choices)], onBack);
    }

    function startCredentials(onBack, submitLabel = p.connection ? i18n.prompts.save : i18n.providers.connect) {
      if (['amazon-bedrock', 'google-vertex'].includes(p.id)) return showCloudChoice(onBack, submitLabel);
      const extra = [];
      if (p.id.startsWith('cloudflare-')) extra.push(authText.accountId);
      if (p.id === 'cloudflare-ai-gateway') extra.push(authText.gatewayId);
      const label = ({ google: 'Gemini API Key', azure: 'Azure OpenAI API Key' })[p.id] || keyName;
      showKeyForm(label, true, extra, onBack, submitLabel);
    }

    // OAuth Steps
    function showBrowserAuth(onBack, directWaiting = false) {
      function showReady() {
        const startBtn = button(authText.signIn(accountLabel), {
          variant: 'primary',
          icon: 'externalLink',
          onClick: () => showWaiting(showReady),
        });
        const nodes = [startBtn];
        if (p.id === 'google-ai-ultra') {
          const terms = el('a', 'pv-link', authText.googleTerms);
          terms.href = 'https://ai.google.dev/gemini-api/terms#unpaid-services';
          terms.target = '_blank';
          terms.rel = 'noopener noreferrer';
          nodes.push(box('pv-note t-caption', terms));
        }
        renderStage([box('login-form', ...nodes)], onBack);
      }

      function showWaiting(backTarget) {
        const authUrl = 'https://' + browserHost + '/oauth/authorize?client_id=' + p.id + '&state=' + crypto.randomUUID().slice(0, 8);
        const statusLine = waiting(authText.waiting);
        const actionPair = box('login-action-pair',
          ui.createCopyButton(() => authUrl, { label: authText.copyLink, textButton: true }),
          button(i18n.login.open, {
            variant: 'primary',
            icon: 'externalLink',
            onClick: event => complete('oauth', event.currentTarget),
          }),
        );
        const callbackInput = singleField(authText.callback);
        const submitCallback = button(authText.submit, {
          onClick() {
            const val = callbackInput.value();
            if (!val) return callbackInput.fail(authText.callbackRequired);
            if (val.length < 6) return callbackInput.fail(authText.callbackLength);
            complete('oauth', submitCallback);
          },
        });
        bindEnter(callbackInput, submitCallback);
        renderStage([box('login-form',
          statusLine,
          actionPair,
          el('hr', 'pv-divider'),
          box('connection-callback-row', callbackInput.root, box('callback-action', submitCallback)),
        )], backTarget);
      }

      if (directWaiting && p.id !== 'google-ai-ultra') showWaiting(onBack);
      else showReady();
    }

    function showCopyCodeAuth(onBack) {
      const authUrl = 'https://claude.ai/oauth/authorize?response_type=code&state=' + crypto.randomUUID().slice(0, 8);
      const actionPair = box('login-action-pair',
        button(authText.enterCode, { icon: 'edit', onClick: () => codeEntry.control.focus() }),
        ui.createCopyButton(() => authUrl, { label: authText.copyLink, textButton: true }),
      );
      const codeEntry = secretField(authText.code, false, authText.code);
      const submitBtn = button(authText.submit, {
        variant: 'primary',
        onClick() {
          const val = codeEntry.value();
          if (!val) return codeEntry.fail(authText.codeRequired);
          if (val.length < 6) return codeEntry.fail(authText.codeLength);
          complete('oauth', submitBtn);
        },
      });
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
      const codeBox = deviceCode(targetHost, code, remainText, authText.copyDeviceCode);
      const progress = waiting(authText.verifying);
      const openVerify = button(authText.verify, {
        variant: 'primary',
        icon: 'externalLink',
        onClick: () => complete('oauth', openVerify),
      });
      renderStage([box('login-form', codeBox, progress, openVerify)], onBack);
      countdown = setInterval(() => {
        remain -= 1;
        if (remain <= 0) {
          stop();
          const err = errorStatus(authText.expired);
          const retryBtn = button(authText.refresh, { variant: 'primary', icon: 'refresh', onClick: () => showDeviceAuth(onBack, enterpriseDomain) });
          renderStage([box('login-form', err, retryBtn)], onBack);
          return;
        }
        const mins = Math.floor(remain / 60);
        const secs = String(remain % 60).padStart(2, '0');
        remainText.textContent = mins + ':' + secs;
      }, 1000);
    }

    function showCopilotDomain(onBack) {
      const domain = singleField(authText.enterpriseDomain);
      const nextBtn = button(authText.getDeviceCode, {
        variant: 'primary',
        onClick() {
          const raw = domain.value();
          const cleaned = raw.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
          if (raw && !/^[\w-]+(\.[\w-]+)+$/.test(cleaned)) return domain.fail(authText.invalidDomain);
          showDeviceAuth(() => showCopilotDomain(onBack), cleaned);
        },
      });
      bindEnter(domain, nextBtn);
      renderStage([box('login-form', domain.root, nextBtn)], onBack);
    }

    function startOAuth(onBack) {
      const again = () => startOAuth(onBack);
      if (p.id === 'anthropic') {
        return renderStage([box('login-choices',
          choiceButton('globe', authText.browser, () => showBrowserAuth(again, true), true),
          choiceButton('code', authText.codeLogin, () => showCopyCodeAuth(again)),
        )], onBack);
      }
      if (['openai-codex', 'radius'].includes(p.id)) {
        return renderStage([box('login-choices',
          choiceButton('globe', authText.browser, () => showBrowserAuth(again, true), true),
          choiceButton('monitor', authText.device, () => showDeviceAuth(again)),
        )], onBack);
      }
      if (p.id === 'github-copilot') return showCopilotDomain(onBack);
      if (['kimi-coding', 'meta', 'xai'].includes(p.id)) return showDeviceAuth(onBack);
      return showBrowserAuth(onBack, !!onBack);
    }

    // Level 1 Entry (Unconnected)
    function showConnect() {
      if (p.custom) {
        const reconnectBtn = button(catalogText.reconnect, { variant: 'primary', onClick: () => editProvider(p, true) });
        renderStage([box('login-form',
          el('p', 't-caption pv-note', [p.protocol, p.endpoint].filter(Boolean).join(i18n.ui.separator)),
          reconnectBtn,
        )]);
        return;
      }

      if (hasOAuth && hasKey) {
        const accountText = p.id === 'anthropic' ? authText.claude : authText.signIn(accountLabel);
        const keyText = authText.connectWith(keyName);
        renderStage([box('login-choices',
          choiceButton('user', accountText, () => startOAuth(showConnect), true),
          choiceButton('key', keyText, () => startCredentials(showConnect)),
        )]);
        return;
      }

      if (hasOAuth) startOAuth(null);
      else startCredentials(null);
    }

    // Connected Management
    function showManagement() {
      const isOAuth = p.connection === 'oauth';
      const rows = [];
      if (p.custom) {
        rows.push(
          row(i18n.custom.protocol, el('span', 't-value', p.protocol || i18n.ui.missing)),
          row(i18n.custom.endpoint, el('span', 't-value', p.endpoint || i18n.ui.missing)),
        );
      }

      const updateLabel = p.custom
        ? authText.editConfiguration
        : isOAuth
          ? i18n.providers.relogin
          : authText.replace(keyName);
      const updateBtn = button(updateLabel, {
        icon: p.custom ? 'edit' : isOAuth ? 'refresh' : 'key',
        onClick() {
          if (p.custom) {
            finish();
            editProvider(p);
          } else if (isOAuth) {
            startOAuth(showManagement);
          } else {
            startCredentials(showManagement, i18n.prompts.save);
          }
        },
      });
      rows.push(row(p.custom ? authText.configuration : i18n.providers.authMethod, updateBtn));

      if (!p.custom && hasOAuth && hasKey) {
        const switchToOAuth = !isOAuth;
        rows.push(row(authText.otherMethods, button(switchToOAuth ? authText.useAccount : authText.switchTo(keyName), {
          onClick: () => (switchToOAuth ? startOAuth(showManagement) : startCredentials(showManagement, i18n.prompts.save)),
        })));
      }

      rows.push(row(i18n.providers.connect, button(i18n.providers.disconnect, {
        icon: 'logout',
        variant: 'destructive',
        onClick: disconnect,
      })));

      const list = box('pv-row-list', ...rows);
      renderPanel(list, finish);
    }

    if (p.connection) showManagement();
    else showConnect();
  }
