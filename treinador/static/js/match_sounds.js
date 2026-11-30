// Match sound effects inspirados em jogos de futebol dos anos 90
const MatchSounds = {
    // Sintetizadores de efeito para partidas com sons mais realistas de futebol
    synths: {
        // Som de gol - combinação de instrumentos para o apito e comemoração
        goal: new Tone.NoiseSynth({
            noise: { type: 'white' },
            envelope: { attack: 0.005, decay: 0.3, sustain: 0.5, release: 1.2 }
        }).toDestination(),

        // Som de cartão amarelo - apito curto seguido de som de papel/cartão
        yellowCard: new Tone.MembraneSynth({
            pitchDecay: 0.01,
            octaves: 3,
            oscillator: { type: 'sine' },
            envelope: { attack: 0.001, decay: 0.1, sustain: 0.01, release: 0.1 }
        }).toDestination(),

        // Som de cartão vermelho - apito mais longo e grave
        redCard: new Tone.MembraneSynth({
            pitchDecay: 0.02,
            octaves: 2,
            oscillator: { type: 'sine' },
            envelope: { attack: 0.001, decay: 0.3, sustain: 0.05, release: 0.3 }
        }).toDestination(),

        // Som de apito do árbitro
        whistle: new Tone.Synth({
            oscillator: { type: 'square4' },
            envelope: { attack: 0.001, decay: 0.05, sustain: 0.03, release: 0.03 }
        }).toDestination(),
        
        // Torcida base - som contínuo e suave
        crowd: new Tone.NoiseSynth({
            noise: { type: 'pink' },
            envelope: { attack: 0.3, decay: 0.5, sustain: 0.3, release: 0.7 }
        }).toDestination(),
        
        // Torcida animada (gols, chances) - som mais intenso
        excitedCrowd: new Tone.NoiseSynth({
            noise: { type: 'white' },
            envelope: { attack: 0.05, decay: 0.8, sustain: 0.6, release: 1.5 }
        }).toDestination(),
        
        // Torcida tensa (finais de jogo, momentos decisivos) - ruído filtrado
        tenseCrowd: new Tone.NoiseSynth({
            noise: { type: 'brown' },
            envelope: { attack: 0.3, decay: 0.7, sustain: 0.5, release: 1.0 }
        }).toDestination(),
        
        // Som de falta/choque entre jogadores
        tackle: new Tone.NoiseSynth({
            noise: { type: 'pink' },
            envelope: { attack: 0.001, decay: 0.15, sustain: 0.01, release: 0.1 }
        }).toDestination(),
        
        // Som de chute na bola
        kick: new Tone.MembraneSynth({
            pitchDecay: 0.1,
            octaves: 5,
            oscillator: { type: 'sine' },
            envelope: { attack: 0.001, decay: 0.1, sustain: 0.01, release: 0.1 }
        }).toDestination()
    },
    
    // Sistema de ambiente sonoro da torcida
    crowdAmbience: {
        intensity: 0,        // 0-10: intensidade atual da torcida
        homeTeamScore: 0,    // placar do time da casa
        awayTeamScore: 0,    // placar do time visitante
        currentMinute: 0,    // minuto atual da partida
        lastEventTime: null, // registro do último evento importante
        ambientSoundInterval: null // intervalo para som ambiente
    },
    
    // Efeitos para processamento de áudio
    effects: {
        filter: new Tone.Filter({
            type: "lowpass",
            frequency: 1200
        }).toDestination(),
        
        distortion: new Tone.Distortion(0.3).toDestination(),
        
        bitCrusher: new Tone.BitCrusher(4).toDestination()
    },
    
    // Conecta sintetizadores a efeitos
    init: function() {
        // Conecta os sintetizadores aos efeitos de áudio
        this.synths.goal.connect(this.effects.bitCrusher);
        this.synths.crowd.connect(this.effects.filter);
        this.synths.tackle.connect(this.effects.distortion);
        
        // Conecta os novos sintetizadores de torcida aos efeitos adequados
        this.synths.excitedCrowd.connect(this.effects.filter);
        this.synths.tenseCrowd.connect(this.effects.filter);
        
        // Configurar volumes iniciais para os sons de torcida
        this.synths.excitedCrowd.volume.value = -15;
        this.synths.tenseCrowd.volume.value = -15;
        
        // Conecta sintetizadores ao volume global do jogo
        Object.values(this.synths).forEach(synth => {
            if (typeof GameSounds !== 'undefined' && GameSounds.volume) {
                synth.connect(GameSounds.volume);
            }
        });
    },

    // Efeito sonoro de gol - mais realista com apito e torcida
    playGoal: function() {
        const now = Tone.now();
        
        // Apito do árbitro para o gol
        this.synths.whistle.triggerAttackRelease("G5", "32n", now);
        
        // Simular efeito de bola na rede com o som de chute
        this.synths.kick.triggerAttackRelease("C2", "16n", now + 0.05);
        
        // Explosão da torcida após o gol (em camadas para realismo)
        this.synths.excitedCrowd.volume.value = -8;  // Volume mais alto
        this.synths.excitedCrowd.triggerAttackRelease("4n", now + 0.1);
        this.synths.excitedCrowd.triggerAttackRelease("2n", now + 0.3);
        
        // Torcida contínua e vibrante
        this.synths.crowd.volume.value = -5;
        this.synths.crowd.triggerAttackRelease("1n", now + 0.5);
        
        // Normalizar volume gradualmente
        setTimeout(() => { this.synths.excitedCrowd.volume.value = -15; }, 1500);
        setTimeout(() => { this.synths.crowd.volume.value = -10; }, 2000);
    },

    // Efeito de cartão amarelo
    playYellowCard: function() {
        const now = Tone.now();
        
        // Apito do árbitro antes do cartão (apito de interrupção)
        this.synths.whistle.triggerAttackRelease("A5", "16n", now);
        this.synths.whistle.triggerAttackRelease("A5", "16n", now + 0.15);
        
        // Som do cartão sendo levantado (som mais rígido/seco)
        this.synths.yellowCard.triggerAttackRelease("D3", "32n", now + 0.3);
        
        // Reação sutil da torcida - murmúrios
        this.synths.crowd.volume.value = -15;
        this.synths.crowd.triggerAttackRelease("8n", now + 0.4);
        this.synths.crowd.volume.value = -10;
    },

    // Efeito de cartão vermelho
    playRedCard: function() {
        const now = Tone.now();
        
        // Apito mais enfático do árbitro
        this.synths.whistle.triggerAttackRelease("G5", "16n", now);
        this.synths.whistle.triggerAttackRelease("G5", "8n", now + 0.2);
        
        // Som do cartão sendo levantado (som mais grave para o vermelho)
        this.synths.redCard.triggerAttackRelease("A2", "16n", now + 0.4);
        
        // Reação mais intensa da torcida
        this.synths.tenseCrowd.volume.value = -8;
        this.synths.tenseCrowd.triggerAttackRelease("4n", now + 0.5);
        
        // Volta ao normal gradualmente
        setTimeout(() => { this.synths.tenseCrowd.volume.value = -15; }, 1200);
    },

    // Efeito de apito do árbitro
    playWhistle: function() {
        const now = Tone.now();
        
        // Som de apito mais realista (dois toques)
        this.synths.whistle.triggerAttackRelease("F5", "32n", now);
        this.synths.whistle.triggerAttackRelease("F5", "16n", now + 0.08);
    },
    
    // Efeito de falta/tackle
    playTackle: function() {
        const now = Tone.now();
        
        // Som de impacto de jogadores
        this.synths.tackle.triggerAttackRelease("8n", now);
        
        // Som de apito para a falta
        this.synths.whistle.triggerAttackRelease("G5", "32n", now + 0.15);
        
        // Reação da torcida - mistura de expectativa e protesto
        this.synths.crowd.volume.value = -12;
        this.synths.crowd.triggerAttackRelease("8n", now + 0.3);
        this.synths.crowd.volume.value = -10;
    },
    
    // Novo: som de chute na bola
    playKick: function() {
        const now = Tone.now();
        this.synths.kick.triggerAttackRelease("C2", "32n", now);
    },
    
    // Efeito de torcida para eventos importantes
    playCrowd: function(intensity) {
        // Intensidade: 1-10
        const volume = -20 + intensity;
        const duration = 0.2 + (intensity / 10);
        
        this.synths.crowd.volume.value = volume;
        this.synths.crowd.triggerAttackRelease(duration + "n");
        setTimeout(() => {
            this.synths.crowd.volume.value = -10;
        }, duration * 1000);
    },
    
    // Iniciar sistema de ambiente sonoro da torcida
    startCrowdAmbience: function() {
        // Parar qualquer intervalo existente
        if (this.crowdAmbience.ambientSoundInterval) {
            clearInterval(this.crowdAmbience.ambientSoundInterval);
        }
        
        // Resetar estado
        this.crowdAmbience.intensity = 2;  // intensidade base (0-10)
        this.crowdAmbience.homeTeamScore = 0;
        this.crowdAmbience.awayTeamScore = 0;
        this.crowdAmbience.currentMinute = 0;
        this.crowdAmbience.lastEventTime = Date.now();
        
        // Criar intervalo para sons ambientes da torcida
        this.crowdAmbience.ambientSoundInterval = setInterval(() => {
            this.playAmbientCrowdNoise();
        }, 5000);  // a cada 5 segundos
    },
    
    // Parar sistema de ambiente sonoro
    stopCrowdAmbience: function() {
        if (this.crowdAmbience.ambientSoundInterval) {
            clearInterval(this.crowdAmbience.ambientSoundInterval);
            this.crowdAmbience.ambientSoundInterval = null;
        }
    },
    
    // Atualizar estado da torcida com base em eventos de jogo
    updateCrowdIntensity: function(eventType, minute, scoreChanged = false) {
        this.crowdAmbience.currentMinute = parseInt(minute, 10);
        
        // Ajustar intensidade com base no tipo de evento
        switch(eventType) {
            case 'goal':
                // Gols são muito empolgantes
                this.crowdAmbience.intensity = Math.min(10, this.crowdAmbience.intensity + 3);
                this.playExcitedCrowd();
                break;
                
            case 'red-card':
                // Cartões vermelhos aumentam a tensão
                this.crowdAmbience.intensity = Math.min(9, this.crowdAmbience.intensity + 2);
                this.playTenseCrowd();
                break;
                
            case 'yellow-card':
                // Cartões amarelos aumentam um pouco a tensão
                this.crowdAmbience.intensity = Math.min(8, this.crowdAmbience.intensity + 1);
                this.playCrowd(this.crowdAmbience.intensity);
                break;
                
            case 'whistle':
                // Apitos podem ser início ou fim de períodos
                if (minute === 0) {
                    // Início do jogo
                    this.crowdAmbience.intensity = 4;
                    this.playExcitedCrowd();
                } else if (minute === 45) {
                    // Intervalo
                    this.crowdAmbience.intensity = 3;
                    this.playCrowd(this.crowdAmbience.intensity);
                } else if (minute === 46) {
                    // Início segundo tempo
                    this.crowdAmbience.intensity = 4;
                    this.playExcitedCrowd();
                } else {
                    // Fim do jogo
                    this.crowdAmbience.intensity = 5;
                    this.playExcitedCrowd();
                    // Parar o sistema de ambiente quando terminar
                    setTimeout(() => this.stopCrowdAmbience(), 3000);
                }
                break;
                
            case 'stoppage-time':
                // Acréscimos aumentam a tensão
                this.crowdAmbience.intensity = Math.min(8, this.crowdAmbience.intensity + 2);
                this.playTenseCrowd();
                break;
        }
        
        // Registra a hora do último evento
        this.crowdAmbience.lastEventTime = Date.now();
    },
    
    // Tocar som ambiente da torcida de acordo com a intensidade atual
    playAmbientCrowdNoise: function() {
        const now = Date.now();
        const timeSinceLastEvent = now - this.crowdAmbience.lastEventTime;
        
        // Diminuir intensidade gradualmente se não houver eventos recentes
        if (timeSinceLastEvent > 10000) { // mais de 10 segundos
            this.crowdAmbience.intensity = Math.max(2, this.crowdAmbience.intensity - 0.5);
        }
        
        // Ajustar intensidade com base no minuto do jogo
        if (this.crowdAmbience.currentMinute >= 85) {
            // Final de jogo mais intenso
            this.crowdAmbience.intensity = Math.max(this.crowdAmbience.intensity, 4);
        }
        
        // Diferentes tipos de reação da torcida baseado na intensidade
        if (this.crowdAmbience.intensity >= 7) {
            // Torcida muito animada
            this.playTenseCrowd(0.3);  // volume mais baixo para ambiente
        } else if (this.crowdAmbience.intensity >= 4) {
            // Torcida animada
            this.playExcitedCrowd(0.2);  // volume baixo para ambiente
        } else {
            // Torcida normal
            this.playCrowd(Math.max(1, this.crowdAmbience.intensity));
        }
    },
    
    // Torcida animada/eufórica (gols, início de jogo)
    playExcitedCrowd: function(volumeModifier = 1) {
        const now = Tone.now();
        const intensity = this.crowdAmbience.intensity;
        const volume = -25 + (intensity * volumeModifier);
        
        this.synths.excitedCrowd.volume.value = volume;
        this.synths.excitedCrowd.triggerAttackRelease("8n", now);
        this.synths.excitedCrowd.triggerAttackRelease("16n", now + 0.2);
        
        // Retornar ao volume normal
        setTimeout(() => {
            this.synths.excitedCrowd.volume.value = -15;
        }, 800);
    },
    
    // Torcida tensa (momentos decisivos, cartões)
    playTenseCrowd: function(volumeModifier = 1) {
        const now = Tone.now();
        const intensity = this.crowdAmbience.intensity;
        const volume = -25 + (intensity * volumeModifier);
        
        this.synths.tenseCrowd.volume.value = volume;
        this.synths.tenseCrowd.triggerAttackRelease("4n", now);
        
        // Retornar ao volume normal
        setTimeout(() => {
            this.synths.tenseCrowd.volume.value = -15;
        }, 1000);
    }
};

// Match simulation animation
document.addEventListener('DOMContentLoaded', function() {
    // Inicializa efeitos sonoros de partida
    if (typeof MatchSounds.init === 'function') {
        MatchSounds.init();
    }
    
    const simulationLog = document.getElementById('match-simulation-log');
    if (!simulationLog) return; // Evita erros se não estiver na página de partida
    
    const events = JSON.parse(simulationLog.dataset.events || '[]');
    let currentEventIndex = parseInt(
        simulationLog.dataset.startIndex || '0',
        10,
    );
    let simulationSpeed = 1000; // Default: 1 segundo por minuto (normal)
    let isPaused = false;
    let isHalfTime = false;
    let simulationInterval;
    
    // Botões de velocidade
    const speedButtons = {
        normal: document.getElementById('speed-normal'),
        fast: document.getElementById('speed-fast'),
        super: document.getElementById('speed-super')
    };
    
    // Painel de substituições
    const substitutionPanel = document.getElementById('half-time-substitutions');
    const waitingMessage = document.getElementById('match-waiting-message');
    const phaseDisplay = document.getElementById('match-phase');
    const completeAction = document.getElementById('match-complete-action');
    
    // Configurar os controles de velocidade
    if (speedButtons.normal) {
        speedButtons.normal.addEventListener('click', function() {
            setSimulationSpeed(1000); // 1 segundo por minuto
            highlightActiveSpeedButton('normal');
        });
    }
    
    if (speedButtons.fast) {
        speedButtons.fast.addEventListener('click', function() {
            setSimulationSpeed(500); // 0.5 segundos por minuto
            highlightActiveSpeedButton('fast');
        });
    }
    
    if (speedButtons.super) {
        speedButtons.super.addEventListener('click', function() {
            setSimulationSpeed(200); // 0.2 segundos por minuto
            highlightActiveSpeedButton('super');
        });
    }
    
    function showHalfTimePanel() {
        isHalfTime = true;
        pauseSimulation();
        if (phaseDisplay) {
            phaseDisplay.textContent = 'INTERVALO';
        }
        if (substitutionPanel) {
            substitutionPanel.classList.remove('d-none');
        }
        if (waitingMessage) {
            waitingMessage.classList.add('d-none');
        }
        if (simulationLog) {
            simulationLog.scrollTop = simulationLog.scrollHeight;
        }
    }
    
    function setSimulationSpeed(speed) {
        simulationSpeed = speed;
        
        // Se a simulação já começou, reiniciar com nova velocidade
        if (simulationInterval) {
            clearInterval(simulationInterval);
            if (!isPaused) {
                startSimulationInterval();
            }
        }
    }
    
    function highlightActiveSpeedButton(speedType) {
        // Remove active class from all buttons
        Object.values(speedButtons).forEach(btn => {
            if (btn) btn.classList.remove('active');
        });
        
        // Add active class to selected button
        if (speedButtons[speedType]) {
            speedButtons[speedType].classList.add('active');
        }
    }

    // Tone.js pode lançar erro ao agendar sons muito próximos (velocidade
    // "Super Rápido"). Som nunca deve interromper a narração/placar.
    function safeSound(fn) {
        try {
            fn();
        } catch (err) {
            console.warn('Som ignorado:', err && err.message);
        }
    }

    function addEventToLog(event) {
        const eventDiv = document.createElement('div');
        eventDiv.className = `match-event ${event.type}`;
        eventDiv.innerHTML = `
            <span class="minute">${event.minute}'</span>
            <span class="description">${event.description}</span>
        `;
        simulationLog.appendChild(eventDiv);
        simulationLog.scrollTop = simulationLog.scrollHeight;

        if (event.type === 'whistle' && event.description.includes('intervalo')) {
            showHalfTimePanel();
        } else if (event.type === 'whistle' &&
                   event.description.includes('segundo tempo')) {
            isHalfTime = false;
            if (phaseDisplay) {
                phaseDisplay.textContent = '2º TEMPO';
            }
        } else if (event.type === 'whistle' &&
                   event.description.includes('Fim de jogo')) {
            isPaused = true;
            if (phaseDisplay) {
                phaseDisplay.textContent = 'FIM DE JOGO';
            }
            if (completeAction) {
                completeAction.classList.remove('d-none');
            }
        }

        // Play corresponding sound
        switch(event.type) {
            case 'goal':
                safeSound(() => MatchSounds.playGoal());
                updateScore(event.description);
                // Atualizar sistema de intensidade da torcida
                safeSound(() => MatchSounds.updateCrowdIntensity('goal', event.minute, true));
                break;
            case 'yellow-card':
                safeSound(() => MatchSounds.playYellowCard());
                safeSound(() => MatchSounds.updateCrowdIntensity('yellow-card', event.minute));
                break;
            case 'red-card':
                safeSound(() => MatchSounds.playRedCard());
                safeSound(() => MatchSounds.updateCrowdIntensity('red-card', event.minute));
                break;
            case 'whistle':
                safeSound(() => MatchSounds.playWhistle());
                safeSound(() => MatchSounds.updateCrowdIntensity('whistle', event.minute));
                break;
            case 'stoppage-time':
                // Som especial para anúncio de acréscimos
                safeSound(() => MatchSounds.playWhistle());
                safeSound(() => MatchSounds.playCrowd(5));
                safeSound(() => MatchSounds.updateCrowdIntensity('stoppage-time', event.minute));
                break;
            case 'chance':
                safeSound(() => MatchSounds.playKick());
                safeSound(() => MatchSounds.playCrowd(5));
                safeSound(() => MatchSounds.updateCrowdIntensity('chance', event.minute));
                break;
            case 'foul':
                safeSound(() => MatchSounds.playTackle());
                safeSound(() => MatchSounds.updateCrowdIntensity('foul', event.minute));
                break;
            default:
                // Para todos os outros eventos, apenas atualizar o minuto atual
                MatchSounds.crowdAmbience.currentMinute = parseInt(event.minute, 10);
                break;
        }
        
        // Atualizar o cronômetro com o minuto atual
        const minuteDisplay = event.minute.toString();
        if (!minuteDisplay.includes('+')) {
            document.getElementById('current-minute').textContent = event.minute;
        } else {
            document.getElementById('current-minute').textContent = minuteDisplay;
        }
    }
    
    function updateScore(description) {
        // Extrair o placar da descrição do gol
        // Formato: "GOL! Jogador marca para Time! Time1 X x Y Time2"
        const scoreRegex = /(\d+) x (\d+)/;
        const match = description.match(scoreRegex);
        
        if (match && match.length === 3) {
            const homeScore = match[1];
            const awayScore = match[2];
            
            // Atualizar o placar na tela
            document.getElementById('home-score').textContent = homeScore;
            document.getElementById('away-score').textContent = awayScore;
        }
    }
    
    function pauseSimulation() {
        isPaused = true;
        if (simulationInterval) {
            clearInterval(simulationInterval);
        }
    }
    
    function resumeSimulation() {
        isPaused = false;
        if (!isHalfTime) {
            startSimulationInterval();
        }
    }
    
    function startSimulationInterval() {
        if (isPaused || isHalfTime) return;
        simulationInterval = setInterval(processNextEvent, simulationSpeed);
    }
    
    function processNextEvent() {
        if (currentEventIndex >= events.length) {
            // Fim da simulação
            clearInterval(simulationInterval);
            return;
        }
        
        const event = events[currentEventIndex];
        addEventToLog(event);
        currentEventIndex++;
    }

    // Start simulation when the page loads
    if (events.length > 0) {
        // Iniciar o sistema de ambiente sonoro da torcida
        MatchSounds.startCrowdAmbience();
        
        // Iniciar com o primeiro evento (apito inicial)
        processNextEvent();
        // Continuar com o resto dos eventos
        startSimulationInterval();
    }
});
