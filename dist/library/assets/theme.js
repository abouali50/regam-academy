try { const theme = localStorage.getItem('regam-maths-theme'); if (['dark', 'light'].includes(theme)) document.documentElement.dataset.theme = theme; } catch {}
