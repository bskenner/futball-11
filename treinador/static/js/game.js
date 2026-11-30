// Game animation and interaction handling
document.addEventListener('DOMContentLoaded', function() {
    // Match simulation animations
    const simulateMatchBtn = document.querySelector('form[action*="simulate_match"] button');
    if (simulateMatchBtn) {
        simulateMatchBtn.addEventListener('click', function(e) {
            e.preventDefault();
            simulateMatchBtn.disabled = true;
            simulateMatchBtn.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Simulando...';
            simulateMatchBtn.form.submit();
        });
    }

    // Team management interactions
    const managementForms = document.querySelectorAll('form[action*="manage_team"]');
    if (managementForms && managementForms.length > 0) {
        managementForms.forEach(form => {
            if (form) {
                form.addEventListener('submit', function(e) {
                    const button = form.querySelector('button');
                    if (!button) return;
                    
                    button.disabled = true;

                    // Add loading spinner
                    const originalText = button.innerHTML;
                    button.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Processando...';

                    // Play upgrade sound
                    if (typeof GameSounds !== 'undefined' && GameSounds) {
                        GameSounds.playUpgrade();
                    }

                    // Re-enable after animation
                    setTimeout(() => {
                        button.disabled = false;
                        button.innerHTML = originalText;
                    }, 1000);
                });
            }
        });
    }

    // Update stats with animations
    function animateValue(element, start, end, duration) {
        if (!element) return;

        let startTimestamp = null;
        const step = (timestamp) => {
            if (!startTimestamp) startTimestamp = timestamp;
            const progress = Math.min((timestamp - startTimestamp) / duration, 1);
            const value = Math.floor(progress * (end - start) + start);
            element.textContent = value;
            if (progress < 1) {
                window.requestAnimationFrame(step);
            }
        };
        window.requestAnimationFrame(step);
    }

    // Tooltips initialization
    const tooltipTriggerList = [].slice.call(document.querySelectorAll('[data-bs-toggle="tooltip"]'));
    tooltipTriggerList.map(function (tooltipTriggerEl) {
        return new bootstrap.Tooltip(tooltipTriggerEl);
    });

    // Player stats hover effect
    const playerRows = document.querySelectorAll('table tbody tr');
    playerRows.forEach(row => {
        row.addEventListener('mouseenter', function() {
            this.classList.add('table-active');
        });
        row.addEventListener('mouseleave', function() {
            this.classList.remove('table-active');
        });
    });

    // Money formatter
    function formatMoney(amount) {
        return new Intl.NumberFormat('pt-BR', {
            style: 'currency',
            currency: 'BRL'
        }).format(amount);
    }

    // Update money display with animation
    const moneyElement = document.querySelector('.money-display');
    if (moneyElement) {
        const currentMoney = parseInt(moneyElement.dataset.value);
        moneyElement.textContent = formatMoney(currentMoney);
    }

    // Play victory/defeat sounds based on match results
    const matchResult = document.querySelector('.card-body');
    if (matchResult) {
        const homeScoreEl = matchResult.querySelector('.col:first-child h1');
        const awayScoreEl = matchResult.querySelector('.col:last-child h1');
        const homeTeamEl = matchResult.querySelector('.col:first-child');
        
        if (homeScoreEl && awayScoreEl && homeTeamEl) {
            const homeScore = parseInt(homeScoreEl.textContent);
            const awayScore = parseInt(awayScoreEl.textContent);
            const isHomeTeam = homeTeamEl.classList.contains('current-team');

            if ((isHomeTeam && homeScore > awayScore) || (!isHomeTeam && awayScore > homeScore)) {
                GameSounds.playVictory();
            } else if ((isHomeTeam && homeScore < awayScore) || (!isHomeTeam && awayScore < homeScore)) {
                GameSounds.playDefeat();
            }
        }
    }
});