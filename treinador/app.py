import os
import json
import logging
from datetime import timedelta
from flask import Flask, render_template, request, session, redirect, url_for, flash
from flask_sqlalchemy import SQLAlchemy
from flask_session import Session
from sqlalchemy.orm import DeclarativeBase
from game_logic import GameState

# Configure logging
logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

class Base(DeclarativeBase):
    pass

db = SQLAlchemy(model_class=Base)
# create the app
app = Flask(__name__)
app.secret_key = os.environ.get("SESSION_SECRET", "dev_key_123")  # Definindo uma chave padrão

# Configuração do Flask-Session
app.config['SESSION_TYPE'] = 'filesystem'
app.config['SESSION_FILE_DIR'] = 'flask_session'
app.config['SESSION_PERMANENT'] = False
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(minutes=30)
Session(app)

# configure the database, relative to the app instance folder
app.config["SQLALCHEMY_DATABASE_URI"] = os.environ.get("DATABASE_URL")
app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {
    "pool_recycle": 300,
    "pool_pre_ping": True,
}
# initialize the app with the extension, flask-sqlalchemy >= 3.0.x
db.init_app(app)

with app.app_context():
    # Make sure to import the models here or their tables won't be created
    import models  # noqa: F401
    db.create_all()

# Load initial game data
try:
    with open('data/initial_data.json', 'r', encoding='utf-8') as f:
        data = f.read()
        logger.debug(f"Loading initial data: {data[:200]}...")
        initial_data = json.loads(data)
        logger.info("Successfully loaded initial data")
except Exception as e:
    logger.error(f"Error loading initial data: {str(e)}")
    initial_data = {"teams": []}

@app.route('/')
def index():
    # Filter only Serie F teams
    serie_f_teams = [team for team in initial_data['teams'] if team['division'] == 'F']
    logger.debug(f"Found {len(serie_f_teams)} Serie F teams")
    return render_template('index.html', teams=serie_f_teams)


@app.route('/favicon.ico')
def favicon():
    """Evita o 404 automático do navegador usando um asset do jogo."""
    return app.send_static_file('img/avatars/manager1_green.svg')


@app.route('/start_game', methods=['POST'])
def start_game():
    try:
        team_id = request.form.get('team')
        logger.debug(f"Starting game with team_id: {team_id}")

        if not team_id:
            logger.error("No team selected")
            flash('Por favor, selecione um time.', 'error')
            return redirect(url_for('index'))

        # Verify if team exists in initial data
        team_exists = any(team['id'] == team_id for team in initial_data['teams'])
        if not team_exists:
            logger.error(f"Team {team_id} not found in initial data")
            flash('Time selecionado não encontrado.', 'error')
            return redirect(url_for('index'))

        # Create new game state
        logger.debug("Creating new game state")
        game_state = GameState(team_id, initial_data)
        game_state.generate_fixtures()

        # Store game state in session
        session['game_state'] = game_state.to_dict()
        logger.debug(f"Game state stored in session: {list(session['game_state'].keys())}")

        return redirect(url_for('game_view'))
    except Exception as e:
        logger.error(f"Error starting game: {str(e)}")
        import traceback
        logger.error(traceback.format_exc())
        flash('Erro ao iniciar o jogo. Por favor, tente novamente.', 'error')
        return redirect(url_for('index'))

@app.route('/game')
def game_view():
    logger.debug("Accessing game view")
    if 'game_state' not in session:
        logger.error("No game state in session")
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))
    if session.get('pending_match'):
        return redirect(url_for('match_view'))

    try:
        game_state_dict = session['game_state']
        logger.debug(f"Game state keys in session: {list(game_state_dict.keys())}")

        # Ensure extra_teams exists
        if 'extra_teams' not in game_state_dict:
            game_state_dict['extra_teams'] = []

        game_state = GameState.from_dict(game_state_dict)
        logger.info("Game state loaded successfully")
        logger.debug(f"Current team: {game_state.current_team.name}")
        
        # Pegar resultados recentes das partidas para exibir
        round_results = session.get('all_round_results', [])
        
        return render_template('game.html', game_state=game_state, round_results=round_results)
    except Exception as e:
        logger.error(f"Error loading game state: {str(e)}")
        import traceback
        logger.error(traceback.format_exc())
        flash('Erro ao carregar o jogo. Por favor, tente novamente.', 'error')
        return redirect(url_for('index'))


def _render_live_match(game_state, match_result):
    """Renderiza a partida começando no ponto salvo do acompanhamento."""
    events = match_result.get('events', [])
    half_time_index = next(
        (
            index for index, event in enumerate(events)
            if event.get('type') == 'whistle'
            and 'intervalo' in event.get('description', '').lower()
        ),
        None,
    )
    second_half = match_result.get('phase') == 'second_half'
    if second_half and half_time_index is not None:
        initial_events = events[:half_time_index + 1]
        start_event_index = half_time_index + 1
    else:
        initial_events = []
        start_event_index = 0

    initial_score = [0, 0]
    for event in initial_events:
        if event.get('score'):
            initial_score = list(event['score'])

    initial_minute = initial_events[-1]['minute'] if initial_events else 0
    return render_template(
        'match.html',
        game_state=game_state,
        result=match_result,
        initial_events=initial_events,
        start_event_index=start_event_index,
        initial_score=initial_score,
        initial_minute=initial_minute,
        second_half=second_half,
    )


@app.route('/simulate_match', methods=['POST'])
def simulate_match():
    if 'game_state' not in session:
        return redirect(url_for('index'))

    try:
        if session.get('pending_match'):
            return redirect(url_for('match_view'))

        game_state = GameState.from_dict(session['game_state'])
        
        # Capturar a tática escolhida pelo usuário
        tactic = request.form.get('tactic', 'Equilibrado')
        game_state.current_team.coach.style = tactic
        
        match_result = game_state.simulate_match()

        # Rodadas infinitas: se a temporada acabou, processa o fim de
        # temporada e já inicia a próxima no mesmo clique
        if 'error' in match_result:
            season_result = game_state.end_season()
            flash(f'Fim da temporada! Você terminou em {season_result["position"]}º lugar.', 'info')

            if 'unlocked_achievements' in season_result and season_result['unlocked_achievements']:
                for achievement in season_result['unlocked_achievements']:
                    flash(f'Conquista desbloqueada: {achievement["name"]}', 'success')

            if season_result['is_champion']:
                flash(f'Parabéns! Você é o campeão da Série {season_result["current_division"]}!', 'success')
            if season_result['promotion']:
                flash(f'Seu time foi promovido para a Série {season_result["current_division"]}!', 'success')
            if season_result['relegation']:
                flash(f'Seu time foi rebaixado para a Série {season_result["current_division"]}!', 'warning')

            # Gerar nova temporada e simular a primeira rodada imediatamente
            game_state.generate_fixtures()
            match_result = game_state.simulate_match()

        # Incluir os resultados da rodada atual
        if hasattr(game_state, 'current_round_results'):
            match_result['current_round_results'] = game_state.current_round_results
            
            # Atualizar lista de resultados de rodadas para exibir na tela do jogo
            if 'all_round_results' not in session:
                session['all_round_results'] = []
                
            session['all_round_results'].append(game_state.current_round_results)
            # Manter apenas os últimos 5 resultados
            if len(session['all_round_results']) > 5:
                session['all_round_results'] = session['all_round_results'][-5:]

        # Verificar se houve lesões nos eventos da partida
        if 'events' in match_result:
            injured_players = [event['player'] for event in match_result['events'] 
                             if event.get('type') == 'injury']
            if injured_players:
                for player_name in injured_players:
                    flash(f'⚠️ Lesão! {player_name} se machucou durante a partida.', 'warning')

        session['game_state'] = game_state.to_dict()
        match_result['phase'] = 'first_half'
        session['pending_match'] = match_result
        return _render_live_match(game_state, match_result)
    except Exception as e:
        logger.error(f"Error simulating match: {str(e)}")
        flash('Erro ao simular partida. Por favor, tente novamente.', 'error')
        return redirect(url_for('game_view'))


@app.route('/match')
def match_view():
    """Exibe a partida pendente e permite acompanhar os dois tempos."""
    if 'game_state' not in session:
        return redirect(url_for('index'))
    pending_match = session.get('pending_match')
    if not pending_match:
        return redirect(url_for('game_view'))

    try:
        game_state = GameState.from_dict(session['game_state'])
        return _render_live_match(game_state, pending_match)
    except Exception as e:
        logger.error(f"Error loading pending match: {str(e)}")
        flash('Erro ao carregar a partida pendente.', 'error')
        return redirect(url_for('game_view'))


@app.route('/finish_match', methods=['POST'])
def finish_match():
    """Continua após o intervalo e finaliza a partida pendente."""
    if 'game_state' not in session:
        return redirect(url_for('index'))
    pending_match = session.get('pending_match')
    if not pending_match:
        return redirect(url_for('game_view'))

    try:
        game_state = GameState.from_dict(session['game_state'])
        outgoing_ids = request.form.getlist('sub_out_pid')
        incoming_ids = request.form.getlist('sub_in_pid')
        substitutions = []
        for outgoing_pid, incoming_pid in zip(outgoing_ids, incoming_ids):
            if outgoing_pid or incoming_pid:
                if not outgoing_pid or not incoming_pid:
                    flash('Selecione quem sai e quem entra em cada troca.', 'error')
                    return redirect(url_for('match_view'))
                substitutions.append((outgoing_pid, incoming_pid))

        result = game_state.apply_halftime_substitutions(
            game_state.current_team, substitutions)
        if not result['success']:
            flash(result['reason'], 'error')
            return redirect(url_for('match_view'))

        if result['count']:
            flash(
                f'{result["count"]} substituição(ões) realizada(s) no intervalo.',
                'success',
            )
        else:
            flash('Você continuou sem fazer alterações no time.', 'info')

        pending_match['phase'] = 'second_half'
        session['game_state'] = game_state.to_dict()
        session['pending_match'] = pending_match
        return _render_live_match(game_state, pending_match)
    except Exception as e:
        logger.error(f"Error finishing match: {str(e)}")
        flash('Erro ao continuar a partida.', 'error')
        return redirect(url_for('match_view'))


@app.route('/complete_match', methods=['POST'])
def complete_match():
    """Mostra o resultado depois que o segundo tempo termina."""
    if 'game_state' not in session:
        return redirect(url_for('index'))
    pending_match = session.get('pending_match')
    if not pending_match:
        return redirect(url_for('game_view'))
    if pending_match.get('phase') != 'second_half':
        flash('Aguarde o intervalo para continuar a partida.', 'warning')
        return redirect(url_for('match_view'))

    try:
        game_state = GameState.from_dict(session['game_state'])
        session.pop('pending_match', None)
        return render_template(
            'match_result.html',
            game_state=game_state,
            result=pending_match,
        )
    except Exception as e:
        logger.error(f"Error completing match: {str(e)}")
        flash('Erro ao finalizar a partida.', 'error')
        return redirect(url_for('match_view'))


@app.route('/manage_team', methods=['POST'])
def manage_team():
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))

    try:
        game_state = GameState.from_dict(session['game_state'])
        action = request.form.get('action')

        if action == 'improve_stadium':
            result = game_state.improve_stadium()
            if result['success']:
                flash(f"Estádio melhorado para o nível {result['new_level']}!", 'success')
                
                # Verificar se houve conquistas desbloqueadas
                if 'unlocked_achievements' in result and result['unlocked_achievements']:
                    for achievement in result['unlocked_achievements']:
                        flash(f'Conquista desbloqueada: {achievement["name"]}', 'success')
            else:
                flash(f"Dinheiro insuficiente. Necessário: R$ {result['required']:,.2f}", 'error')

        elif action == 'improve_training':
            result = game_state.improve_training()
            if result['success']:
                flash(f"Centro de treinamento melhorado para o nível {result['new_level']}!", 'success')
                
                # Verificar se houve conquistas desbloqueadas
                if 'unlocked_achievements' in result and result['unlocked_achievements']:
                    for achievement in result['unlocked_achievements']:
                        flash(f'Conquista desbloqueada: {achievement["name"]}', 'success')
            else:
                flash(f"Dinheiro insuficiente. Necessário: R$ {result['required']:,.2f}", 'error')

        session['game_state'] = game_state.to_dict()
        return redirect(url_for('game_view'))

    except Exception as e:
        logger.error(f"Error in team management: {str(e)}")
        flash('Erro ao gerenciar o time. Por favor, tente novamente.', 'error')
        return redirect(url_for('game_view'))

@app.route('/transfers')
def transfers():
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))

    try:
        game_state = GameState.from_dict(session['game_state'])
        available_players = game_state.get_available_players()
        squad_full = not game_state.current_team.has_roster_capacity()
        return render_template('transfers.html', 
                             game_state=game_state, 
                             available_players=available_players,
                             squad_full=squad_full,
                             pending_transfer=None)
    except Exception as e:
        logger.error(f"Error accessing transfer market: {str(e)}")
        flash('Erro ao acessar o mercado de transferências.', 'error')
        return redirect(url_for('game_view'))

@app.route('/make_transfer', methods=['POST'])
def make_transfer():
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))

    try:
        game_state = GameState.from_dict(session['game_state'])

        if not game_state.current_team.has_roster_capacity():
            flash('Não é possível contratar jogadores: o elenco principal já tem 21 jogadores.', 'error')
            return redirect(url_for('transfers'))

        player_pid = request.form.get('player_pid')
        player_name = request.form.get('player_name')
        from_team_name = request.form.get('from_team')

        # Encontrar o time e o jogador. Quando o formulário fornece um pid,
        # ele é a única forma válida de selecionar o jogador: nomes podem se
        # repetir em saves antigos.
        from_team = None
        player = None
        for division in game_state.division_teams.values():
            for team in division:
                if team.name != from_team_name:
                    continue

                from_team = team
                if player_pid:
                    player = next(
                        (p for p in team.players if p.pid == player_pid),
                        None,
                    )
                elif player_name:
                    player = next(
                        (p for p in team.players if p.name == player_name),
                        None,
                    )
                break
            if from_team and player:
                break

        if not from_team or not player:
            flash('Jogador ou time não encontrado.', 'error')
            return redirect(url_for('transfers'))

        if from_team.name == game_state.current_team.name:
            flash('Não é possível transferir um jogador para o mesmo time.', 'error')
            return redirect(url_for('transfers'))

        if request.form.get('action') == 'review':
            pending_transfer = {
                'player': player,
                'from_team': from_team,
                'fee': game_state.calculate_transfer_fee(player),
            }
            return render_template(
                'transfers.html',
                game_state=game_state,
                available_players=game_state.get_available_players(),
                squad_full=not game_state.current_team.has_roster_capacity(),
                pending_transfer=pending_transfer,
            )

        # Executar a transferência
        result = game_state.transfer_player(from_team, game_state.current_team, player)
        if result['success']:
            flash(f'Transferência de {player.name} concluída com sucesso!', 'success')
            
            # Verificar se houve conquistas desbloqueadas
            if 'unlocked_achievements' in result and result['unlocked_achievements']:
                for achievement in result['unlocked_achievements']:
                    flash(f'Conquista desbloqueada: {achievement["name"]}', 'success')
                    
            session['game_state'] = game_state.to_dict()
        else:
            flash(f'Não foi possível realizar a transferência. {result.get("reason", "Verifique seu orçamento.")}', 'error')

        return redirect(url_for('transfers'))
    except Exception as e:
        logger.error(f"Error making transfer: {str(e)}")
        flash('Erro ao realizar transferência.', 'error')
        return redirect(url_for('transfers'))

@app.route('/media')
def media():
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))

    try:
        game_state = GameState.from_dict(session['game_state'])
        media_stats = game_state.get_media_stats()
        # A geração de rumores acontece ao preparar o painel; salvar aqui
        # garante que o próximo GET mostre exatamente a mesma seleção.
        session['game_state'] = game_state.to_dict()
        return render_template('media.html', game_state=game_state, media_stats=media_stats)
    except Exception as e:
        logger.error(f"Error accessing media page: {str(e)}")
        flash('Erro ao acessar página de mídia.', 'error')
        return redirect(url_for('game_view'))

@app.route('/profile')
def profile():
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))

    try:
        game_state = GameState.from_dict(session['game_state'])
        
        # Verificar se já existe um gerente na sessão
        manager = session.get('manager', {})
        if not manager:
            # Se não existir, criar um gerente padrão
            manager = {
                'name': 'Gerente',
                'style': 'manager1',
                'color': 'green'
            }
            session['manager'] = manager
            
        return render_template('profile.html', game_state=game_state, manager=manager)
    except Exception as e:
        logger.error(f"Error accessing profile page: {str(e)}")
        flash('Erro ao acessar página de perfil.', 'error')
        return redirect(url_for('game_view'))
        
@app.route('/achievements')
def achievements():
    """Visualização de conquistas"""
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))
        
    try:
        game_state = GameState.from_dict(session['game_state'])
        
        # Obter todas as conquistas disponíveis e desbloqueadas
        all_achievements = game_state._available_achievements
        user_achievements = {a.id: a for a in game_state.manager.achievements}
        
        # Preparar dados para o template
        achievements_data = {
            'unlocked': [],
            'locked': []
        }
        
        # Separar conquistas desbloqueadas e bloqueadas
        for ach_id, achievement in all_achievements.items():
            if ach_id in user_achievements:
                achievements_data['unlocked'].append(user_achievements[ach_id])
            else:
                achievements_data['locked'].append(achievement)
                
        return render_template('achievements.html', 
                              game_state=game_state,
                              achievements=achievements_data)
    except Exception as e:
        logger.error(f"Error accessing achievements page: {str(e)}")
        flash('Erro ao acessar página de conquistas.', 'error')
        return redirect(url_for('game_view'))

@app.route('/save_profile', methods=['POST'])
def save_profile():
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))

    try:
        # Obter os dados do formulário
        manager_name = request.form.get('manager_name')
        avatar_style = request.form.get('avatar_style')
        avatar_color = request.form.get('avatar_color')
        
        allowed_styles = {f'manager{i}' for i in range(1, 7)}
        allowed_colors = {'green', 'blue', 'red', 'yellow', 'purple'}

        # Validar os dados e restringir os nomes dos arquivos de avatar
        if (not manager_name or not avatar_style or not avatar_color
                or avatar_style not in allowed_styles
                or avatar_color not in allowed_colors):
            flash('Por favor, preencha todos os campos.', 'error')
            return redirect(url_for('profile'))
            
        # Atualizar os dados do gerente na sessão
        manager = {
            'name': manager_name,
            'style': avatar_style,
            'color': avatar_color,
            'avatar': f'/static/img/avatars/{avatar_style}_{avatar_color}.svg'
        }
        session['manager'] = manager

        # Manter o perfil visível e o estado do jogo sincronizados.
        game_state = GameState.from_dict(session['game_state'])
        game_state.manager.name = manager_name
        game_state.manager.avatar_style = avatar_style
        game_state.manager.avatar_color = avatar_color
        session['game_state'] = game_state.to_dict()
        
        flash('Perfil atualizado com sucesso!', 'success')
        return redirect(url_for('game_view'))
    except Exception as e:
        logger.error(f"Error saving profile: {str(e)}")
        flash('Erro ao salvar perfil.', 'error')
        return redirect(url_for('profile'))

@app.route('/match_history')
def match_history():
    """Exibe o histórico de partidas do time"""
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))
        
    try:
        game_state = GameState.from_dict(session['game_state'])
        
        # Obter as últimas partidas do time atual
        team_name = game_state.current_team.name
        matches = game_state.get_match_history(team_name=team_name, limit=20)
        
        return render_template('match_history.html', 
                              game_state=game_state,
                              matches=matches)
    except Exception as e:
        logger.error(f"Error accessing match history: {str(e)}")
        flash('Erro ao acessar histórico de partidas.', 'error')
        return redirect(url_for('game_view'))

@app.route('/player_stats')
def player_stats():
    """Exibe estatísticas detalhadas dos jogadores"""
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))
        
    try:
        game_state = GameState.from_dict(session['game_state'])
        
        # Obter estatísticas de todos os jogadores do time atual
        team_name = game_state.current_team.name
        stats = game_state.get_player_stats(team_name=team_name)
        
        return render_template('player_stats.html', 
                              game_state=game_state,
                              stats=stats)
    except Exception as e:
        logger.error(f"Error accessing player statistics: {str(e)}")
        flash('Erro ao acessar estatísticas dos jogadores.', 'error')
        return redirect(url_for('game_view'))

@app.route('/divisions')
def divisions():
    """Visualiza a classificação de todas as 6 divisões"""
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))
        
    try:
        game_state = GameState.from_dict(session['game_state'])
        
        # Organizar times por divisão e ordenar por pontos
        all_divisions = {}
        for division_name in ['A', 'B', 'C', 'D', 'E', 'F']:
            teams = game_state.division_teams.get(division_name, [])
            # Ordenar por pontos (decrescente)
            sorted_teams = sorted(teams, key=lambda x: x.points, reverse=True)
            all_divisions[division_name] = sorted_teams
        
        return render_template('divisions.html', 
                              game_state=game_state,
                              all_divisions=all_divisions)
    except Exception as e:
        logger.error(f"Error accessing divisions: {str(e)}")
        flash('Erro ao acessar classificação das divisões.', 'error')
        return redirect(url_for('game_view'))

@app.route('/promote_youth', methods=['POST'])
def promote_youth():
    """Promove um jogador da categoria de base para o elenco principal"""
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))

    try:
        game_state = GameState.from_dict(session['game_state'])
        player_pid = request.form.get('player_pid')

        result = game_state.promote_youth_player(game_state.current_team, player_pid)
        if result['success']:
            flash(f'{result["player"]} foi promovido da base para o elenco principal!', 'success')
            session['game_state'] = game_state.to_dict()
        else:
            flash(f'Não foi possível promover o jogador. {result.get("reason", "")}', 'error')

        return redirect(url_for('game_view'))
    except Exception as e:
        logger.error(f"Error promoting youth player: {str(e)}")
        flash('Erro ao promover jogador da base.', 'error')
        return redirect(url_for('game_view'))

@app.route('/update_lineup', methods=['POST'])
def update_lineup():
    """Atualiza o elenco: troca jogador entre titular/banco e salva formação"""
    if 'game_state' not in session:
        flash('Sessão expirada. Por favor, inicie um novo jogo.', 'error')
        return redirect(url_for('index'))
    
    try:
        game_state = GameState.from_dict(session['game_state'])
        
        # Atualizar formação se enviada
        formation = request.form.get('formation')
        if formation and formation in ['4-4-2', '4-3-3', '3-5-2', '4-5-1']:
            game_state.current_team.formation = formation
        
        # Processar swaps de jogadores (por pid; fallback por nome)
        player_pid = request.form.get('player_pid')
        player_name = request.form.get('player_name')
        if player_pid or player_name:
            if player_pid:
                player = next((p for p in game_state.current_team.players if p.pid == player_pid), None)
            else:
                player = next((p for p in game_state.current_team.players if p.name == player_name), None)
            if player:
                # Verificar limite de starters (máx 11)
                current_starters = [p for p in game_state.current_team.players if p.is_starter]
                if player.is_starter:
                    # Movendo para banco
                    if len(current_starters) <= 11:
                        flash('A escalação precisa manter 11 titulares.', 'warning')
                    else:
                        player.is_starter = False
                else:
                    # Movendo para titular - verificar limite
                    if len(current_starters) < 11:
                        player.is_starter = True
                    else:
                        flash('Você já tem 11 titulares. Remova alguém do time antes.', 'warning')
        
        # Salvar game state
        session['game_state'] = game_state.to_dict()
        logger.info(f"Lineup updated - Formation: {game_state.current_team.formation}")
        
        return redirect(url_for('game_view'))
    except Exception as e:
        logger.error(f"Error updating lineup: {str(e)}")
        flash('Erro ao atualizar elenco.', 'error')
        return redirect(url_for('game_view'))