// Session observation and click-to-focus adapted from dsh-notification 0.2.0
// by Nishit Patel (MIT). Served directly by the DSH client module loader.
window.__ModuleLoader__.load({
  id: 'dsh-notify-plus',
  factory: () => ({
    inject: ['sessions', 'uiSession', 'uiSession:sessionStatus', 'uiWorkspace'],
    apply(ctx, config = {}) {
      ctx.effect(() => {
        const list = ctx.get('sessions').list
        const pending = ctx.uiSession.pendingInteractions
        const status = ctx.uiSession.sessionStatus
        const controller = new AbortController()
        const { signal } = controller
        const browser = config.browser !== false && typeof Notification !== 'undefined'
        const title = config.title || 'DeepSeek Harness'
        const minMs = config.minTurnDurationMs ?? 5000
        const rows = new Map()
        const focused = () => document.visibilityState === 'visible' && document.hasFocus()
        const url = action => '/plugins/dsh-notify-plus/' + action

        function stopAsking() {
          window.removeEventListener('pointerdown', ask, true)
          window.removeEventListener('keydown', ask, true)
        }
        function ask() {
          stopAsking()
          try { Notification.requestPermission().catch(() => {}) } catch {}
        }
        if (browser && Notification.permission === 'default') {
          window.addEventListener('pointerdown', ask, true)
          window.addEventListener('keydown', ask, true)
        }

        function show(id, text, label) {
          if (!browser || Notification.permission !== 'granted') return
          if (config.browserOnlyWhenHidden !== false && focused()) return
          try {
            const notice = new Notification(title, {
              body: label && label !== id ? label + ' — ' + text : text,
              tag: 'dsh-notify-plus:' + id,
            })
            notice.onclick = () => {
              notice.close()
              if (signal.aborted) return
              try { window.focus() } catch {}
              fetch(url('focus'), {
                method: 'POST', headers: { 'x-dsh-notify-plus-action': 'focus' }, keepalive: true,
              }).catch(() => {})
              ctx.uiWorkspace.openSession(id)
            }
          } catch {}
        }

        function scan() {
          const snap = list.getSnapshot()
          const statuses = status?.getSnapshot()
          const interactions = pending?.getSnapshot()
          const ids = new Set(snap.ids ?? Object.keys(snap.byId))
          for (const id of rows.keys()) if (!ids.has(id)) rows.delete(id)
          for (const id of ids) {
            const row = snap.byId[id]
            if (!row || row.origin === 'subagent') continue
            const state = statuses?.get(id)
            const waiting = state?.pendingInteraction ?? interactions?.get(id)
            const running = !!(row.running ?? state?.running)
            const old = rows.get(id)
            const started = running && old && !old.running ? Date.now() : old?.started
            rows.set(id, { running, waiting, started })
            if (!old) continue
            if (waiting != null && old.waiting == null && config.notifyOnApproval !== false) {
              const kind = typeof waiting === 'string' ? waiting : 'input'
              show(id, 'Waiting for you — ' + kind, row.displayTitle)
            }
            if (old.running && !running && waiting == null) {
              if (state?.completionFailed) {
                if (config.notifyOnError !== false) show(id, 'Agent error', row.displayTitle)
              } else if (config.notifyOnIdle !== false) {
                const ms = started == null ? null : Date.now() - started
                if (ms === null || ms >= minMs) {
                  show(id, ms === null ? 'Agent finished' : 'Agent finished — ' + Math.round(ms / 1000) + 's', row.displayTitle)
                }
              }
            }
          }
        }

        // Navigation also works when ordinary browser notifications are off.
        async function navigate(initial = false) {
          if (signal.aborted || config.nativeApprovals === false || config.notifyOnApproval === false) return
          const checkOnly = !focused()
          if (checkOnly && initial !== true) return
          try {
            const res = await fetch(url('navigation'), {
              method: 'POST', headers: { 'x-dsh-approval': checkOnly ? 'ready' : 'navigate' }, signal, cache: 'no-store',
            })
            if (res.status !== 200) return
            const { sessionId } = await res.json()
            if (!signal.aborted && typeof sessionId === 'string' && sessionId) ctx.uiWorkspace.openSession(sessionId)
          } catch {}
        }
        const offs = []
        if (browser) {
          scan()
          offs.push(list.subscribe(scan))
          if (status) offs.push(status.subscribe(scan))
        }
        if (pending) offs.push(pending.subscribe(() => { if (browser) scan(); void navigate() }))
        window.addEventListener('focus', navigate)
        void navigate(true)
        return () => {
          controller.abort()
          stopAsking()
          for (const off of offs) off()
          window.removeEventListener('focus', navigate)
        }
      }, 'notify-plus client')
    },
  }),
})
