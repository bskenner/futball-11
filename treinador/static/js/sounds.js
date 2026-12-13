// Game sound effects and audio management
const GameSounds = {
    // Configuração de sintetizadores
    synths: {
        victory: new Tone.PolySynth({
            oscillator: { type: 'square8' },
            envelope: { attack: 0.01, decay: 0.2, sustain: 0.2, release: 0.8 }
        }).toDestination(),

        defeat: new Tone.PolySynth({
            oscillator: { type: 'sawtooth' },
            envelope: { attack: 0.01, decay: 0.3, sustain: 0.1, release: 0.8 }
        }).toDestination(),

        upgrade: new Tone.PolySynth({
            oscillator: { type: 'sine' },
            envelope: { attack: 0.01, decay: 0.1, sustain: 0.3, release: 0.5 }
        }).toDestination(),
        
        menuClick: new Tone.Synth({
            oscillator: { type: 'square' },
            envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.1 }
        }).toDestination(),
        
        transfer: new Tone.PolySynth({
            oscillator: { type: 'triangle' },
            envelope: { attack: 0.01, decay: 0.2, sustain: 0.1, release: 0.5 }
        }).toDestination()
    },
    
    // Configuração para efeitos
    effects: {
        // Bit crusher para um som mais "8-bits"
        bitCrusher: new Tone.BitCrusher(4).toDestination(),
        // Reverb para profundidade
        reverb: new Tone.Reverb(1.5).toDestination(),
        // Chorus para textura
        chorus: new Tone.Chorus(4, 2.5, 0.5).toDestination()
    },
    
    // Controle de volume global
    volume: new Tone.Volume(-12).toDestination(),
    isMuted: false,
    
    // Inicialização dos efeitos
    init: function() {
        // Conecta os sintetizadores aos efeitos
        this.synths.victory.connect(this.effects.reverb);
        this.synths.defeat.connect(this.effects.reverb);
        this.synths.transfer.connect(this.effects.chorus);
        
        // Conecta todos ao controle de volume
        Object.values(this.synths).forEach(synth => {
            synth.connect(this.volume);
        });
        
        // Ajusta o volume global
        this.volume.volume.value = -10;
    },
    
    // Alterna entre som ligado/desligado
    toggleMute: function() {
        this.isMuted = !this.isMuted;
        this.volume.volume.value = this.isMuted ? -Infinity : -10;
        
        // Atualiza o ícone do botão
        const muteBtn = document.getElementById('sound-toggle');
        if (muteBtn) {
            muteBtn.innerHTML = this.isMuted ? 
                '<i class="fas fa-volume-mute"></i>' : 
                '<i class="fas fa-volume-up"></i>';
        }
    },

    // Efeitos sonoros do jogo
    playVictory: function() {
        const now = Tone.now();
        // Melodia vitorisa estilo anos 90
        this.synths.victory.triggerAttackRelease(["C4", "E4", "G4"], "8n", now);
        this.synths.victory.triggerAttackRelease(["D4", "F4", "A4"], "8n", now + 0.2);
        this.synths.victory.triggerAttackRelease(["E4", "G4", "C5"], "4n", now + 0.4);
    },

    playDefeat: function() {
        const now = Tone.now();
        // Som de derrota estilo game over dos anos 90
        this.synths.defeat.triggerAttackRelease("E4", "8n", now);
        this.synths.defeat.triggerAttackRelease("E4", "8n", now + 0.1);
        this.synths.defeat.triggerAttackRelease(["C4", "G3"], "4n", now + 0.2);
        this.synths.defeat.triggerAttackRelease(["B3", "G3"], "2n", now + 0.4);
    },

    playUpgrade: function() {
        const now = Tone.now();
        // Som de powerup estilo jogo antigo
        this.synths.upgrade.triggerAttackRelease("C4", "32n", now);
        this.synths.upgrade.triggerAttackRelease("E4", "32n", now + 0.05);
        this.synths.upgrade.triggerAttackRelease("G4", "32n", now + 0.1);
        this.synths.upgrade.triggerAttackRelease("C5", "8n", now + 0.15);
    },
    
    playMenuClick: function() {
        // Som de menu
        this.synths.menuClick.triggerAttackRelease("G4", "32n");
    },
    
    playTransfer: function() {
        const now = Tone.now();
        // Som de transferência realizada
        this.synths.transfer.triggerAttackRelease(["C4", "E4"], "16n", now);
        this.synths.transfer.triggerAttackRelease(["E4", "G4"], "16n", now + 0.1);
        this.synths.transfer.triggerAttackRelease(["G4", "C5"], "8n", now + 0.2);
    }
};

// Adiciona controles de som à página
function addSoundControls() {
    // Cria o container de controles
    const soundControls = document.createElement('div');
    soundControls.className = 'retro-sound-controls';
    soundControls.innerHTML = `
        <button id="sound-toggle" class="retro-sound-btn" title="Ligar/Desligar Sons">
            <i class="fas fa-volume-up"></i>
        </button>
    `;
    
    // Adiciona ao DOM
    document.body.appendChild(soundControls);
    
    // Configura os eventos
    document.getElementById('sound-toggle').addEventListener('click', () => {
        GameSounds.toggleMute();
    });
}

// Set up observer for DOM changes and inicializa sons
document.addEventListener('DOMContentLoaded', function() {
    // Inicializa o sistema de sons
    GameSounds.init();
    
    // Adiciona controles de som
    addSoundControls();
    
    // Adiciona sons aos cliques de botões
    document.addEventListener('click', function(e) {
        if (e.target.tagName === 'BUTTON' || 
            (e.target.tagName === 'A' && e.target.classList.contains('btn'))) {
            GameSounds.playMenuClick();
        }
    });
    
    // Observa mudanças no DOM para notificações de sucesso/erro
    const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            if (mutation.type === 'childList') {
                const messages = document.querySelectorAll('.alert');
                messages.forEach(message => {
                    if (message.classList.contains('alert-success')) {
                        GameSounds.playVictory();
                    } else if (message.classList.contains('alert-danger')) {
                        GameSounds.playDefeat();
                    }
                });
            }
        });
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });
});
// ── Futba11: proteção contra erros de agendamento do Tone.js ──
// O Tone.js lança "Start time must be strictly greater than previous start time"
// quando o mesmo sintetizador recebe dois eventos fora de ordem (por exemplo,
// sons repetidos em "Super Rápido" ou notas agendadas no passado). Em vez de
// quebrar a página, empurramos o novo evento para logo depois do anterior.
(function guardToneStartTimes() {
    if (typeof Tone === 'undefined') return;
    const EPS = 0.001;
    const seen = new Set();
    const protos = [];
    for (const name of ['Synth', 'MembraneSynth', 'NoiseSynth', 'PolySynth', 'MetalSynth', 'MonoSynth', 'FMSynth', 'AMSynth', 'DuoSynth', 'PluckSynth']) {
        let c = Tone[name] && Tone[name].prototype;
        while (c && c !== Object.prototype) {
            if (!seen.has(c)) { seen.add(c); protos.push(c); }
            c = Object.getPrototypeOf(c);
        }
    }
    const adjust = (inst, time) => {
        let t;
        try { t = Tone.Time(time === undefined ? Tone.now() : time).toSeconds(); } catch (e) { t = Tone.now(); }
        const last = inst.__futba11LastStart;
        if (last !== undefined && t <= last) t = last + EPS;
        inst.__futba11LastStart = t;
        return t;
    };
    for (const proto of protos) {
        for (const method of ['triggerAttackRelease', 'triggerAttack', 'start']) {
            if (!Object.prototype.hasOwnProperty.call(proto, method)) continue;
            const orig = proto[method];
            if (typeof orig !== 'function' || orig.__futba11Guarded) continue;
            let wrapped;
            // Se ainda assim o Tone.js recusar o agendamento, o som é ignorado
            // (aviso no console) em vez de interromper a página.
            const safe = (self, args) => {
                try { return orig.apply(self, args); }
                catch (err) { console.warn('Som ignorado:', err && err.message); return self; }
            };
            if (method === 'triggerAttackRelease') {
                wrapped = function (notes, duration, time, velocity) {
                    return safe(this, [notes, duration, adjust(this, time), velocity]);
                };
            } else if (method === 'triggerAttack') {
                wrapped = function (notes, time, velocity) {
                    return safe(this, [notes, adjust(this, time), velocity]);
                };
            } else {
                wrapped = function (time, ...rest) {
                    return safe(this, [adjust(this, time), ...rest]);
                };
            }
            wrapped.__futba11Guarded = true;
            proto[method] = wrapped;
        }
    }
})();
