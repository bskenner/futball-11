import random
import uuid
from dataclasses import dataclass, field
from typing import List, Dict, Optional, Tuple, NamedTuple, Set
from datetime import datetime, timedelta


# Mapeia posições abreviadas (formato do JSON de dados) para as posições em português
POSITION_MAP = {
    'GK': 'Goleiro',
    'DF': 'Zagueiro',
    'CB': 'Zagueiro',
    'LB': 'Zagueiro',
    'RB': 'Zagueiro',
    'MF': 'Meio Campo',
    'CM': 'Meio Campo',
    'DM': 'Meio Campo',
    'AM': 'Meio Campo',
    'FW': 'Atacante',
    'ST': 'Atacante',
}


# Nomes para gerar jogadores da categoria de base
_YOUTH_FIRST_NAMES = [
    'João', 'Pedro', 'Lucas', 'Gabriel', 'Matheus', 'Rafael', 'Gustavo',
    'Felipe', 'Bruno', 'Thiago', 'Vinícius', 'Kaio', 'Enzo', 'Miguel',
    'Davi', 'Arthur', 'Caio', 'Igor', 'Samuel', 'Yuri', 'Wesley', 'Ryan'
]
_YOUTH_LAST_NAMES = [
    'Silva', 'Santos', 'Oliveira', 'Souza', 'Lima', 'Pereira', 'Costa',
    'Ferreira', 'Almeida', 'Nascimento', 'Araújo', 'Ribeiro', 'Carvalho',
    'Gomes', 'Martins', 'Rocha', 'Barbosa', 'Moreira', 'Teixeira', 'Dias'
]

# A categoria de base é pequena: todos os jogadores listados estão aptos para
# promoção ao elenco principal.
MIN_YOUTH_SQUAD_SIZE = 1
MAX_YOUTH_SQUAD_SIZE = 7
MAX_MAIN_SQUAD_SIZE = 21
MIN_PLAYER_AGE = 15
MAX_PLAYER_AGE = 45
MIN_HAPPINESS = 1
MAX_HAPPINESS = 5
_YOUTH_POSITIONS = ('Goleiro', 'Zagueiro', 'Meio Campo', 'Atacante')


def generate_youth_player(team_name: str,
                          index: Optional[int] = None,
                          rng: Optional[random.Random] = None) -> 'Player':
    """Gera um jogador da base. Com rng/index determinísticos, o mesmo jogador
    (incl. pid) é gerado em toda carga — necessário para sessões antigas."""
    rng = rng or random.Random()
    position = (_YOUTH_POSITIONS[index % len(_YOUTH_POSITIONS)]
                if index is not None else rng.choice(_YOUTH_POSITIONS))
    name = f"{rng.choice(_YOUTH_FIRST_NAMES)} {rng.choice(_YOUTH_LAST_NAMES)}"
    player = Player(name=name,
                    strength=rng.randint(15, 35),
                    personality=rng.choice(
                        ['Calmo', 'Explosivo', 'Líder', 'Tímido']),
                    is_special=False,
                    salary=rng.randint(1000, 5000),
                    is_starter=False,
                     position=position,
                     age=rng.randint(16, 19),
                     happiness=rng.randint(2, 5))
    if index is not None:
        player.pid = uuid.uuid5(
            uuid.NAMESPACE_OID,
            f"youth|{team_name}|{index}|{name}|{player.strength}").hex[:12]
    return player


def generate_youth_squad(team_name: str) -> List['Player']:
    """Gera de 1 a 7 jogadores de base de forma determinística."""
    rng = random.Random(f"youth:{team_name}")
    squad_size = rng.randint(MIN_YOUTH_SQUAD_SIZE, MAX_YOUTH_SQUAD_SIZE)
    return [
        generate_youth_player(team_name, index=i, rng=rng)
        for i in range(squad_size)
    ]


def normalize_youth_squad(team_name: str,
                          youth_players: Optional[List['Player']]) -> List['Player']:
    """Mantém de 1 a 7 jogadores de base e pids únicos.

    Saves antigos podem não ter categoria de base ou podem ter uma lista
    maior que o limite atual. Os primeiros sete atletas existentes são
    preservados; quando a lista está ausente ou vazia, uma nova lista
    determinística de 1 a 7 jogadores é gerada.
    """
    youth_players = list(youth_players or [])[:MAX_YOUTH_SQUAD_SIZE]
    if not youth_players:
        return generate_youth_squad(team_name)

    seen_pids = set()
    normalized = []

    for index, player in enumerate(youth_players):
        while player.pid in seen_pids:
            player.pid = uuid.uuid5(
                uuid.NAMESPACE_OID, f"youth|{team_name}|duplicate|{index}|{player.pid}"
            ).hex[:12]
        seen_pids.add(player.pid)
        player.is_starter = False
        normalized.append(player)

    return normalized


def normalize_main_squad(players: List['Player']) -> List['Player']:
    """Keep the first 21 players when loading an oversized main squad.

    Legacy or malformed saves may contain more players than the current main
    squad limit. Preserve players in their serialized order so migration is
    deterministic and does not discard valid earlier entries.
    """
    return list(players[:MAX_MAIN_SQUAD_SIZE])


def normalize_main_roster_pids(players: List['Player']) -> List['Player']:
    """Ensure main-roster player IDs are unique and stable when loading saves.

    A malformed or older save can contain the same explicit pid more than
    once. Keep the first occurrence unchanged and derive deterministic
    replacements for later occurrences without depending on object identity or
    random UUIDs.
    """
    seen_pids = set()
    for index, player in enumerate(players):
        original_pid = player.pid
        if original_pid not in seen_pids:
            seen_pids.add(original_pid)
            continue

        collision = 1
        while True:
            replacement_pid = uuid.uuid5(
                uuid.NAMESPACE_OID,
                f"main-roster|{original_pid}|{index}|{collision}",
            ).hex[:12]
            if replacement_pid not in seen_pids:
                player.pid = replacement_pid
                seen_pids.add(replacement_pid)
                break
            collision += 1

    return players


def normalize_game_roster_pids(teams: List['Team']) -> List['Team']:
    """Ensure main-roster player IDs are unique across the whole game state.

    Match statistics are keyed by player ID, so IDs that are unique only
    within each team can still cause players from opposing teams to overwrite
    one another.  Keep the first occurrence and derive stable replacements
    for later collisions.  The caller provides the canonical team order so
    loading the same save always produces the same IDs.
    """
    seen_pids = set()
    for team in teams:
        for index, player in enumerate(team.players):
            original_pid = player.pid
            if original_pid not in seen_pids:
                seen_pids.add(original_pid)
                continue

            collision = 1
            while True:
                replacement_pid = uuid.uuid5(
                    uuid.NAMESPACE_OID,
                    f"game-roster|{team.name}|{original_pid}|"
                    f"{index}|{collision}",
                ).hex[:12]
                if replacement_pid not in seen_pids:
                    player.pid = replacement_pid
                    seen_pids.add(replacement_pid)
                    break
                collision += 1

    return teams


def migrate_match_history_player_stats(
        match_history: List[Dict],
        teams: List['Team'],
        legacy_player_ids: Dict[Tuple[str, int], str]) -> List[Dict]:
    """Re-key legacy match statistics after repairing roster player IDs.

    Older saves can contain the same pid in opposing rosters.  Match-history
    entries also store the player's team and name, so use that embedded
    identity before falling back to the old pid.  Ambiguous entries keep their
    original key rather than being assigned to a potentially wrong player.
    """
    player_refs = []
    for team in teams:
        for index, player in enumerate(team.players):
            player_refs.append({
                "team": team.name,
                "index": index,
                "legacy_pid": legacy_player_ids.get(
                    (team.name, index), player.pid),
                "player": player,
            })

    def normalized_position(position):
        return POSITION_MAP.get(position, position)

    def find_player(stat_key, stat):
        embedded_ids = [stat_key]
        embedded_pid = stat.get("pid")
        if embedded_pid not in embedded_ids:
            embedded_ids.append(embedded_pid)
        team_name = stat.get("team")
        candidates = [
            ref for ref in player_refs
            if not team_name or ref["team"] == team_name
        ]

        name = stat.get("name")
        if name:
            named = [ref for ref in candidates
                     if ref["player"].name == name]
            position = normalized_position(stat.get("position"))
            if position:
                positioned = [
                    ref for ref in named
                    if ref["player"].position == position
                ]
                if len(positioned) == 1:
                    return positioned[0]["player"]
            if len(named) == 1:
                return named[0]["player"]

        for identity_key in ("legacy_pid", "current_pid"):
            matches = [
                ref for ref in candidates
                if (ref[identity_key] if identity_key == "legacy_pid"
                    else ref["player"].pid) in embedded_ids
            ]
            if len(matches) == 1:
                return matches[0]["player"]

        return None

    migrated_history = []
    for match in match_history or []:
        migrated_match = dict(match)
        player_stats = match.get("player_stats", {})
        if not isinstance(player_stats, dict):
            migrated_history.append(migrated_match)
            continue

        migrated_stats = {}
        for stat_key, raw_stat in player_stats.items():
            if not isinstance(raw_stat, dict):
                migrated_stats[stat_key] = raw_stat
                continue
            stat = dict(raw_stat)
            player = find_player(stat_key, stat)
            if player is not None:
                stat_key = player.pid
                stat["pid"] = player.pid
            migrated_stats[stat_key] = stat
        migrated_match["player_stats"] = migrated_stats
        migrated_history.append(migrated_match)

    return migrated_history


def build_players(raw_players: List[Dict]) -> List['Player']:
    """Cria jogadores a partir dos dados brutos, normalizando as posições."""
    players = []
    for raw in raw_players:
        data = dict(raw)
        pos = data.get('position', 'Meio Campo')
        data['position'] = POSITION_MAP.get(pos, pos)
        players.append(Player(**data))
    return players


class MediaNews(NamedTuple):
    source: str  # 'tv', 'radio', 'social'
    title: str
    content: str
    sentiment: float  # -1.0 to 1.0
    timestamp: datetime


class MatchRecord(NamedTuple):
    """Registro de uma partida disputada para histórico"""
    home_team: str
    away_team: str
    score: Tuple[int, int]  # (gols_casa, gols_fora)
    date: datetime
    division: str
    round: int
    season: int
    player_stats: Dict[str, Dict]  # Estatísticas indexadas por pid único
    events: List[Dict]  # Lista de eventos da partida


@dataclass
class Achievement:
    id: str
    name: str
    description: str
    icon: str  # Nome do ícone a ser usado
    unlock_date: Optional[datetime] = None
    level: int = 1  # Nível da conquista (1-3)

    def is_unlocked(self) -> bool:
        return self.unlock_date is not None

    def unlock(self, date: Optional[datetime] = None) -> None:
        if not self.is_unlocked():
            self.unlock_date = date or datetime.now()

    def to_dict(self) -> Dict:
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "icon": self.icon,
            "unlock_date":
            self.unlock_date.isoformat() if self.unlock_date else None,
            "level": self.level,
        }

    @classmethod
    def from_dict(cls, data: Dict) -> 'Achievement':
        unlock_date = data.get("unlock_date")
        if unlock_date:
            unlock_date = datetime.fromisoformat(unlock_date)
        return cls(id=data["id"],
                   name=data["name"],
                   description=data["description"],
                   icon=data["icon"],
                   unlock_date=unlock_date,
                   level=data.get("level", 1))


@dataclass
class Manager:
    name: str
    avatar_style: str  # "manager1", "manager2", etc.
    avatar_color: str  # "green", "blue", "red", "yellow", "purple"
    seasons: int = 0
    promotions: int = 0
    relegations: int = 0
    trophies: int = 0
    achievements: List[Achievement] = field(default_factory=list)

    @classmethod
    def create_default(cls) -> 'Manager':
        return cls(name="Técnico",
                   avatar_style="manager1",
                   avatar_color="green")

    @property
    def avatar_url(self) -> str:
        return f"/static/img/avatars/{self.avatar_style}_{self.avatar_color}.png"

    def has_achievement(self, achievement_id: str) -> bool:
        """Verifica se o gerente possui uma conquista específica"""
        return any(a.id == achievement_id for a in self.achievements)

    def get_achievement(self, achievement_id: str) -> Optional[Achievement]:
        """Obtém uma conquista específica pelo ID"""
        for achievement in self.achievements:
            if achievement.id == achievement_id:
                return achievement
        return None

    def unlock_achievement(self, achievement: Achievement) -> bool:
        """Desbloqueia uma conquista se ainda não estiver desbloqueada"""
        if not achievement.is_unlocked():
            achievement.unlock()
            if not self.has_achievement(achievement.id):
                self.achievements.append(achievement)
            return True
        return False

    def to_dict(self) -> Dict:
        return {
            "name": self.name,
            "avatar_style": self.avatar_style,
            "avatar_color": self.avatar_color,
            "seasons": self.seasons,
            "promotions": self.promotions,
            "relegations": self.relegations,
            "trophies": self.trophies,
            "achievements": [a.to_dict() for a in self.achievements]
        }

    @classmethod
    def from_dict(cls, data: Dict) -> 'Manager':
        manager = cls(name=data.get("name", "Técnico"),
                      avatar_style=data.get("avatar_style", "manager1"),
                      avatar_color=data.get("avatar_color", "green"),
                      seasons=data.get("seasons", 0),
                      promotions=data.get("promotions", 0),
                      relegations=data.get("relegations", 0),
                      trophies=data.get("trophies", 0))

        # Carregar conquistas
        if "achievements" in data:
            manager.achievements = [
                Achievement.from_dict(a) for a in data["achievements"]
            ]

        return manager


@dataclass
class Player:
    name: str
    strength: int
    personality: str
    is_special: bool
    salary: int
    is_starter: bool = True
    position: str = "Meio Campo"  # "Goleiro", "Zagueiro", "Meio Campo", "Atacante"
    age: int = 24
    happiness: int = 3  # Estado de satisfação do jogador (1-5)
    coach_trust: int = 5  # Nível de confiança no técnico (1-10)
    time_at_club: int = 0  # Tempo no clube (em jogos)
    stamina: int = 100  # Fadiga do jogador (0-100)

    # Estatísticas de carreira
    matches_played: int = 0
    goals_scored: int = 0
    assists: int = 0
    yellow_cards: int = 0
    red_cards: int = 0
    clean_sheets: int = 0  # Goleiros: jogos sem sofrer gols
    tackles: int = 0  # Zagueiros: desarmes
    key_passes: int = 0  # Meio Campo: passes decisivos
    shots_on_target: int = 0  # Atacantes: finalizações no gol

    # Identificador estável (jogadores homônimos existem entre e dentro de times)
    pid: str = field(default_factory=lambda: uuid.uuid4().hex[:12])

    def __post_init__(self):
        """Mantém os atributos novos válidos também em dados externos/legados."""
        try:
            self.age = max(MIN_PLAYER_AGE, min(MAX_PLAYER_AGE, int(self.age)))
        except (TypeError, ValueError):
            self.age = 24
        try:
            self.happiness = max(MIN_HAPPINESS,
                                 min(MAX_HAPPINESS, int(self.happiness)))
        except (TypeError, ValueError):
            self.happiness = 3

    def to_dict(self) -> Dict:
        return {
            "pid": self.pid,
            "name": self.name,
            "strength": self.strength,
            "personality": self.personality,
            "is_special": self.is_special,
            "salary": self.salary,
            "position": self.position,
            "age": self.age,
            "happiness": self.happiness,
            "coach_trust": self.coach_trust,
            "time_at_club": self.time_at_club,
            "stamina": self.stamina,
            "is_starter": self.is_starter,
            # Estatísticas
            "matches_played": self.matches_played,
            "goals_scored": self.goals_scored,
            "assists": self.assists,
            "yellow_cards": self.yellow_cards,
            "red_cards": self.red_cards,
            "clean_sheets": self.clean_sheets,
            "tackles": self.tackles,
            "key_passes": self.key_passes,
            "shots_on_target": self.shots_on_target,
        }

    @classmethod
    def from_dict(cls, data: Dict) -> 'Player':
        player = cls(
            name=data["name"],
            strength=data["strength"],
            personality=data["personality"],
            is_special=data["is_special"],
            salary=data["salary"],
            is_starter=data.get("is_starter", True),
            position=data.get("position", "Meio Campo"),
            age=data.get("age", 24),
            happiness=data.get("happiness", 3),
            coach_trust=data.get("coach_trust", 5),
            time_at_club=data.get("time_at_club", 0),
            stamina=data.get("stamina", 100),
            # Estatísticas
            matches_played=data.get("matches_played", 0),
            goals_scored=data.get("goals_scored", 0),
            assists=data.get("assists", 0),
            yellow_cards=data.get("yellow_cards", 0),
            red_cards=data.get("red_cards", 0),
            clean_sheets=data.get("clean_sheets", 0),
            tackles=data.get("tackles", 0),
            key_passes=data.get("key_passes", 0),
            shots_on_target=data.get("shots_on_target", 0))
        # Normalizar posições legadas (GK/DF/MF/FW...)
        player.position = POSITION_MAP.get(player.position, player.position)
        if data.get("pid"):
            player.pid = data["pid"]
        else:
            # Sessão antiga sem pid: gerar um pid DETERMINÍSTICO a partir dos
            # atributos estáveis, para que GET e POST reconstruam o mesmo id
            player.pid = uuid.uuid5(
                uuid.NAMESPACE_OID,
                f"{player.name}|{player.strength}|{player.salary}|"
                f"{player.personality}|{player.position}").hex[:12]
        return player


@dataclass
class Coach:
    name: str
    experience: int  # 1-10
    style: str  # "Ofensivo", "Defensivo", "Equilibrado"
    salary: int
    substitution_style: str = "Balanceado"  # "Ofensivo", "Defensivo", "Balanceado"

    def to_dict(self) -> Dict:
        return {
            "name": self.name,
            "experience": self.experience,
            "style": self.style,
            "salary": self.salary,
            "substitution_style": self.substitution_style
        }

    @classmethod
    def from_dict(cls, data: Dict) -> 'Coach':
        return cls(name=data["name"],
                   experience=data["experience"],
                   style=data["style"],
                   salary=data["salary"],
                   substitution_style=data.get("substitution_style",
                                               "Balanceado"))


class Team:

    def __init__(self,
                 name: str,
                 division: str,
                 players: List[Player],
                 coach: Coach,
                 money: int,
                 stadium_level: int,
                 training_level: int,
                 fan_satisfaction: int,
                 morale: int,
                 points: int = 0,
                 matches_played: int = 0,
                 wins: int = 0,
                 draws: int = 0,
                 losses: int = 0,
                 formation: str = "4-4-2"):
        self.name = name
        self.division = division
        self.players = players
        self.coach = coach
        self.money = money
        self.stadium_level = stadium_level
        self.training_level = training_level
        self.fan_satisfaction = fan_satisfaction
        self.morale = morale
        self.points = points
        self.matches_played = matches_played
        self.wins = wins
        self.draws = draws
        self.losses = losses
        self.formation = formation
        # Categoria de base: de 1 a 7 jogadores aptos para promoção
        self.youth_players: List[Player] = generate_youth_squad(name)
        self.media_rating = 50  # Nova propriedade: avaliação da mídia (0-100)
        self.recent_news: List[MediaNews] = [
        ]  # Nova propriedade: notícias recentes
        # Rumores ficam no estado da equipe para não mudarem a cada
        # carregamento da página e para sobreviverem ao round-trip da sessão.
        self.transfer_rumors: List[Dict] = []
        self.chemistry = 5  # Nível de entrosamento do time (1-10)

    def calculate_chemistry(self) -> int:
        """Calcula o nível de entrosamento do time baseado no tempo dos jogadores no clube, 
        experiência do técnico e confiança dos jogadores no técnico"""
        if not self.players:
            self.chemistry = 1
            return self.chemistry
        avg_time_at_club = sum(p.time_at_club
                               for p in self.players) / len(self.players)
        avg_coach_trust = sum(p.coach_trust
                              for p in self.players) / len(self.players)
        avg_happiness = sum(p.happiness for p in self.players) / len(
            self.players)

        # Tempo no clube e confiança continuam sendo os fatores principais;
        # felicidade ajuda a refletir o ambiente do elenco sem dominar a força.
        chemistry_score = ((avg_time_at_club * 0.4) + (avg_coach_trust * 0.4) +
                           (self.coach.experience * 0.15) +
                           (avg_happiness * 0.05))

        # Normalizar para 1-10
        normalized_chemistry = min(10, max(1, chemistry_score / 5))
        self.chemistry = round(normalized_chemistry)
        return self.chemistry

    @staticmethod
    def calculate_first_year_salary(monthly_salary: int) -> int:
        """Return the player's salary commitment for the first year."""
        return monthly_salary * 12

    def calculate_player_signing_cost(self, player_salary: int,
                                      transfer_fee: int) -> int:
        """Return the transfer fee plus the first year's salary."""
        return transfer_fee + self.calculate_first_year_salary(player_salary)

    def can_afford_player(self, player_salary: int, transfer_fee: int) -> bool:
        total_cost = self.calculate_player_signing_cost(
            player_salary, transfer_fee)
        return self.money >= total_cost and self.has_roster_capacity()

    def has_roster_capacity(self) -> bool:
        """Return whether another player can join the main squad."""
        return len(self.players) < MAX_MAIN_SQUAD_SIZE

    def get_performance_rating(self) -> float:
        base_rating = (self.points * 2 + self.wins * 3 +
                       self.morale / 20) / max(1, self.matches_played)
        coach_bonus = self.coach.experience / 10  # Coach experience affects team performance
        return base_rating * (1 + coach_bonus)

    def generate_media_news(self, match_result: Dict) -> None:
        """Gera notícias baseadas no resultado da partida e estado do time"""
        is_home = match_result['home_team'] == self.name
        score = match_result['score']
        won = (is_home and score[0] > score[1]) or (not is_home
                                                    and score[1] > score[0])

        # Atualizar media_rating baseado no resultado
        if won:
            self.media_rating = min(100,
                                    self.media_rating + random.randint(5, 15))
        else:
            self.media_rating = max(0,
                                    self.media_rating - random.randint(5, 15))

        # Templates de notícias
        news_templates = {
            'tv': {
                'victory': [
                    "{team} domina partida e vence com autoridade",
                    "Show de bola! {team} conquista importante vitória",
                ],
                'defeat': [
                    "Momento difícil: {team} sofre mais uma derrota",
                    "Torcida do {team} cobra melhor desempenho após derrota",
                ],
            },
            'radio': {
                'victory': [
                    "Comentaristas elogiam atuação do {team} em vitória",
                    "{team} mostra força e vence com categoria",
                ],
                'defeat': [
                    "Especialistas analisam crise do {team} após derrota",
                    "Pressão aumenta no {team} depois de mais um resultado negativo",
                ],
            },
            'social': {
                'victory': [
                    "Torcida do {team} comemora nas redes sociais",
                    "#VamoTime: {team} vence e web vai à loucura",
                ],
                'defeat': [
                    "Torcedores criticam desempenho do {team} nas redes",
                    "Memes tomam conta da web após derrota do {team}",
                ],
            },
        }

        # Gerar notícias para cada meio
        for source in ['tv', 'radio', 'social']:
            templates = news_templates[source]['victory' if won else 'defeat']
            sentiment = random.uniform(0.3, 1.0) if won else random.uniform(
                -1.0, -0.3)
            # Nas redes, a reação acompanha também o humor atual da torcida.
            # O ajuste é pequeno para que o resultado continue sendo o fator
            # principal da notícia.
            if source == 'social':
                sentiment += (self.fan_satisfaction - 50) / 250
            sentiment = max(-1.0, min(1.0, sentiment))

            news = MediaNews(
                source=source,
                title=random.choice(templates).format(team=self.name),
                content=self._generate_news_content(won, is_home,
                                                    match_result),
                sentiment=sentiment,
                timestamp=datetime.now())

            self.recent_news.append(news)
            # Manter apenas as 10 notícias mais recentes
            if len(self.recent_news) > 10:
                self.recent_news.pop(0)

    def _generate_news_content(self, won: bool, is_home: bool,
                               match_result: Dict) -> str:
        """Gera conteúdo detalhado para as notícias"""
        opponent = match_result['away_team'] if is_home else match_result[
            'home_team']
        score = match_result['score']
        score_text = f"{score[0]}-{score[1]}" if is_home else f"{score[1]}-{score[0]}"

        if won:
            templates = [
                f"O {self.name} mostrou sua força ao vencer o {opponent} por {score_text}. "
                f"Com essa vitória, a equipe chega aos {self.points} pontos no campeonato.",
                f"Grande resultado para o {self.name}! Vitória por {score_text} sobre o {opponent} "
                f"mantém o time vivo na competição. O técnico {self.coach.name} comemorou o resultado.",
            ]
        else:
            templates = [
                f"Momento complicado para o {self.name} após derrota por {score_text} para o {opponent}. "
                f"Time soma {self.points} pontos e preocupa torcedores.",
                f"O {self.name} não conseguiu superar o {opponent}, perdendo por {score_text}. "
                f"Técnico {self.coach.name} admite necessidade de melhorias.",
            ]

        return random.choice(templates)

    def get_media_stats(self) -> Dict:
        """Retorna estatísticas da cobertura da mídia"""
        avg_happiness = self._average_player_happiness()
        fan_satisfaction = max(0, min(100, int(self.fan_satisfaction)))
        return {
            'rating': self.media_rating,
            'rating_text': self._get_rating_text(),
            'recent_news': self.recent_news,
            'sentiment_distribution': self._calculate_sentiment_distribution(),
            'fan_satisfaction': fan_satisfaction,
            'fan_status': self._get_fan_status(fan_satisfaction),
            'fan_status_class': self._get_fan_status_class(fan_satisfaction),
            'average_happiness': avg_happiness,
            'morale': self.morale,
            'record': {
                'wins': self.wins,
                'draws': self.draws,
                'losses': self.losses,
            },
            'trends': self._get_media_trends(fan_satisfaction,
                                             avg_happiness),
            'transfer_rumors': self.transfer_rumors,
        }

    def _average_player_happiness(self) -> float:
        """Retorna a felicidade média do elenco principal."""
        if not self.players:
            return 0.0
        return round(sum(player.happiness for player in self.players) /
                     len(self.players), 1)

    @staticmethod
    def _get_fan_status(fan_satisfaction: int) -> str:
        if fan_satisfaction >= 70:
            return "Torcida muito satisfeita"
        if fan_satisfaction >= 55:
            return "Torcida satisfeita"
        if fan_satisfaction >= 40:
            return "Torcida dividida"
        return "Torcida insatisfeita"

    @staticmethod
    def _get_fan_status_class(fan_satisfaction: int) -> str:
        if fan_satisfaction >= 55:
            return "success"
        if fan_satisfaction >= 40:
            return "warning"
        return "danger"

    def _get_media_trends(self, fan_satisfaction: int,
                          avg_happiness: float) -> List[Dict]:
        """Resume tendências sem esconder os indicadores que as compõem."""
        if self.wins > self.losses:
            results_label, results_kind = "Resultados em alta", "positive"
        elif self.losses > self.wins:
            results_label, results_kind = "Resultados em queda", "negative"
        else:
            results_label, results_kind = "Resultados equilibrados", "neutral"

        if fan_satisfaction >= 60:
            fans_label, fans_kind = "Torcida mais confiante", "positive"
        elif fan_satisfaction <= 40:
            fans_label, fans_kind = "Torcida cobrando reação", "negative"
        else:
            fans_label, fans_kind = "Torcida aguardando evolução", "neutral"

        if avg_happiness >= 3.5 and self.morale >= 60:
            squad_label, squad_kind = "Elenco demonstra satisfação", "positive"
        elif avg_happiness <= 2.5 or self.morale <= 40:
            squad_label, squad_kind = "Clima interno preocupa", "negative"
        else:
            squad_label, squad_kind = "Clima do elenco estável", "neutral"

        return [
            {
                "label": results_label,
                "kind": results_kind,
                "detail": f"{self.wins}V, {self.draws}E, {self.losses}D",
            },
            {
                "label": fans_label,
                "kind": fans_kind,
                "detail": f"{fan_satisfaction}% de satisfação",
            },
            {
                "label": squad_label,
                "kind": squad_kind,
                "detail": f"Felicidade média {avg_happiness}/5 e moral {self.morale}%",
            },
        ]

    def _get_rating_text(self) -> str:
        """Retorna uma descrição textual da avaliação da mídia"""
        if self.media_rating >= 80:
            return "Excelente fase na mídia"
        elif self.media_rating >= 60:
            return "Boa cobertura da imprensa"
        elif self.media_rating >= 40:
            return "Cobertura neutra da mídia"
        elif self.media_rating >= 20:
            return "Momento difícil na imprensa"
        else:
            return "Crise na mídia"

    def _calculate_sentiment_distribution(self) -> Dict[str, Dict[str, int]]:
        """Calcula a distribuição de sentimento das notícias por fonte"""
        distribution = {
            'tv': {
                'positive': 0,
                'negative': 0
            },
            'radio': {
                'positive': 0,
                'negative': 0
            },
            'social': {
                'positive': 0,
                'negative': 0
            }
        }

        for news in self.recent_news:
            sentiment_type = 'positive' if news.sentiment > 0 else 'negative'
            distribution[news.source][sentiment_type] += 1

        return distribution

    def to_dict(self) -> Dict:
        """Convert team to dictionary for storage"""
        return {
            'name': self.name,
            'division': self.division,
            'players': [p.to_dict() for p in self.players],
            'youth_players': [p.to_dict() for p in self.youth_players],
            'coach': self.coach.to_dict(),
            'money': self.money,
            'stadium_level': self.stadium_level,
            'training_level': self.training_level,
            'fan_satisfaction': self.fan_satisfaction,
            'morale': self.morale,
            'points': self.points,
            'matches_played': self.matches_played,
            'wins': self.wins,
            'draws': self.draws,
            'losses': self.losses,
            'formation': self.formation,
            'media_rating': self.media_rating,
            'chemistry': self.chemistry,
            'recent_news': [n._asdict() for n in self.recent_news],
            'transfer_rumors': self.transfer_rumors,
        }

    @classmethod
    def from_dict(cls, data: Dict) -> 'Team':
        """Create team from dictionary"""
        # Usar o método from_dict para criar os jogadores e treinador
        players = [
            Player.from_dict(p) if isinstance(p, dict) else Player(**p)
            for p in data['players']
        ]
        # Preserve the first serialized players when an old or malformed save
        # exceeds the shared main-squad capacity.
        players = normalize_main_squad(players)
        # Garantir pids únicos dentro do elenco principal. Saves corrompidos
        # também podem repetir um pid explicitamente salvo.
        normalize_main_roster_pids(players)
        # Categoria de base: carregar da sessão ou gerar deterministicamente
        # (sessões antigas não têm — a geração determinística garante os
        # mesmos pids entre GET e POST)
        if 'youth_players' in data:
            youth_players = [
                Player.from_dict(p) for p in data['youth_players']
            ]
        else:
            youth_players = []
        youth_players = normalize_youth_squad(data['name'], youth_players)
        coach = Coach.from_dict(data['coach']) if isinstance(
            data['coach'], dict) else Coach(**data['coach'])
        team = cls(name=data['name'],
                   division=data['division'],
                   players=players,
                   coach=coach,
                   money=data['money'],
                   stadium_level=data['stadium_level'],
                   training_level=data['training_level'],
                   fan_satisfaction=data['fan_satisfaction'],
                   morale=data['morale'],
                   points=data.get('points', 0),
                   matches_played=data.get('matches_played', 0),
                   wins=data.get('wins', 0),
                   draws=data.get('draws', 0),
                   losses=data.get('losses', 0),
                   formation=data.get('formation', '4-4-2'))

        # Aplicar a categoria de base carregada/gerada acima
        team.youth_players = youth_players

        # Restaurar propriedades adicionais se existirem
        if 'media_rating' in data:
            team.media_rating = data['media_rating']
        if 'recent_news' in data:
            restored_news = []
            for news in data['recent_news']:
                news_data = dict(news)
                timestamp = news_data.get('timestamp')
                if isinstance(timestamp, str):
                    try:
                        news_data['timestamp'] = datetime.fromisoformat(timestamp)
                    except ValueError:
                        news_data['timestamp'] = datetime.now()
                restored_news.append(MediaNews(**news_data))
            team.recent_news = restored_news
        if 'transfer_rumors' in data:
            # Aceitar apenas dicionários para que saves antigos ou dados
            # incompletos não interrompam o carregamento da sessão.
            team.transfer_rumors = [
                dict(rumor) for rumor in data['transfer_rumors']
                if isinstance(rumor, dict)
            ]
        if 'chemistry' in data:
            team.chemistry = data['chemistry']
        else:
            # Calcular a química se não estiver nos dados
            team.calculate_chemistry()

        return team


class GameState:

    def __init__(self, team_id: str, initial_data: Dict):
        self.current_team_id = team_id
        self.current_team = self._create_team(team_id, initial_data)
        self.division_teams = self._setup_divisions(initial_data)
        self.division_teams.setdefault(self.current_team.division, []).append(
            self.current_team)
        self.extra_teams = self._setup_extra_teams(initial_data)
        self.manager = Manager.create_default()
        self.current_round = 0
        self.season_results = []
        self.fixtures = []  # Fixtures apenas do time do jogador
        self.fixtures_by_division = {
        }  # Fixtures de todas as divisões {div: [fixtures]}
        self.is_return_leg = False
        self.seasons_played = 0
        self.total_rounds = 14  # 8 times: cada um joga contra 7 adversários x 2 turnos = 14 rodadas
        self.first_window_start = 0
        self.first_window_end = 3  # Rodadas 1-4
        self.second_window_start = 7  # Metade do campeonato
        self.second_window_end = 10  # Rodadas 8-11

        # Histórico de partidas
        self.match_history: List[MatchRecord] = []

        # Inicializar sistema de conquistas
        self.initialize_achievements()

    def initialize_achievements(self):
        """Inicializa as conquistas disponíveis no jogo"""
        # Conquistas de carreira
        self._available_achievements = {
            # Conquistas de carreira
            "first_match":
            Achievement(
                id="first_match",
                name="Primeira Partida",
                description="Disputou sua primeira partida como técnico",
                icon="trophy_bronze",
                level=1),
            "first_win":
            Achievement(id="first_win",
                        name="Primeira Vitória",
                        description="Venceu sua primeira partida como técnico",
                        icon="trophy_bronze",
                        level=1),
            "first_season":
            Achievement(
                id="first_season",
                name="Primeira Temporada",
                description="Completou sua primeira temporada como técnico",
                icon="trophy_bronze",
                level=1),
            "promotion":
            Achievement(
                id="promotion",
                name="Promoção",
                description="Conseguiu uma promoção para uma divisão superior",
                icon="trophy_silver",
                level=2),
            "champion":
            Achievement(id="champion",
                        name="Campeão",
                        description="Venceu uma divisão e conquistou o título",
                        icon="trophy_gold",
                        level=3),

            # Conquistas financeiras
            "first_transfer":
            Achievement(
                id="first_transfer",
                name="Primeira Contratação",
                description="Realizou sua primeira contratação no mercado",
                icon="money_bronze",
                level=1),
            "stadium_upgrade":
            Achievement(id="stadium_upgrade",
                        name="Estádio Melhorado",
                        description="Realizou o primeiro upgrade no estádio",
                        icon="stadium_bronze",
                        level=1),
            "training_upgrade":
            Achievement(id="training_upgrade",
                        name="CT Melhorado",
                        description=
                        "Realizou o primeiro upgrade no centro de treinamento",
                        icon="training_bronze",
                        level=1),

            # Conquistas de mídia
            "media_star":
            Achievement(id="media_star",
                        name="Estrela da Mídia",
                        description="Alcançou 80+ de avaliação da mídia",
                        icon="media_silver",
                        level=2),

            # Conquistas de alto nível
            "serie_a":
            Achievement(id="serie_a",
                        name="Série A",
                        description="Chegou à Série A, a elite do futebol",
                        icon="trophy_gold",
                        level=3),
            "invincible":
            Achievement(id="invincible",
                        name="Invencível",
                        description="Completou uma temporada sem derrotas",
                        icon="trophy_diamond",
                        level=3),
        }

    def _create_team(self, team_id: str, initial_data: Dict) -> Team:
        team_data = next(t for t in initial_data['teams']
                         if t['id'] == team_id)

        # Criar os jogadores do time
        players = build_players(team_data['players'])

        # Verificar se o time tem o mínimo de jogadores por posição
        position_counts = {
            "Goleiro": 0,
            "Zagueiro": 0,
            "Meio Campo": 0,
            "Atacante": 0
        }

        for player in players:
            if player.position in position_counts:
                position_counts[player.position] += 1

        # O elenco inicial tem um goleiro; as demais posições precisam de
        # pelo menos dois jogadores.
        if (position_counts["Goleiro"] < 1 or position_counts["Zagueiro"] < 2
                or position_counts["Meio Campo"] < 2
                or position_counts["Atacante"] < 2):
            print(
                f"Time {team_data['name']} não tem o mínimo de jogadores por posição!"
            )
            print(f"Posições atuais: {position_counts}")

            # Ajustar posições para garantir o mínimo
            available_players = [
                p for p in players if p.position not in position_counts.keys()
            ]

            # Primeiro, atribuir os jogadores sem posição definida
            for player in available_players:
                # Encontrar a posição com menos jogadores
                pos_list = list(position_counts.items())
                pos_list.sort(key=lambda x: x[1])  # Ordenar por quantidade
                min_pos = pos_list[0][0]  # Posição com menos jogadores

                player.position = min_pos
                position_counts[min_pos] += 1

            # Se ainda faltam jogadores em alguma posição, reajustar alguns jogadores
            for pos, count in list(position_counts.items()):
                while count < 2:
                    # Encontrar a posição com mais jogadores
                    pos_list = list(position_counts.items())
                    pos_list.sort(
                        key=lambda x: x[1],
                        reverse=True)  # Ordenar por quantidade (decrescente)
                    max_pos = pos_list[0][0]  # Posição com mais jogadores

                    if position_counts[
                            max_pos] > 2:  # Só reajusta se tiver mais que o mínimo
                        # Encontrar um jogador dessa posição para mudar
                        for player in players:
                            if player.position == max_pos:
                                player.position = pos
                                position_counts[max_pos] -= 1
                                position_counts[pos] += 1
                                count += 1
                                break
                    else:
                        # Se não tiver posição com mais de 2, não tem como equilibrar
                        break

        team = Team(name=team_data['name'],
                    division=team_data['division'],
                    players=players,
                    coach=Coach(**team_data['coach']),
                    money=team_data['initial_money'],
                    stadium_level=1,
                    training_level=1,
                    fan_satisfaction=50,
                    morale=50)
        self._ensure_starters(team)
        return team

    def _ensure_starters(self, team: Team) -> None:
        """Mantém no máximo 11 titulares e recupera escalações vazias."""
        sorted_players = sorted(team.players, key=lambda p: p.strength, reverse=True)
        starters = [p for p in team.players if p.is_starter]

        if not starters:
            starters = sorted_players[:11]

        starter_names = {id(player) for player in starters[:11]}
        for player in team.players:
            player.is_starter = id(player) in starter_names

    def _setup_divisions(self, initial_data: Dict) -> Dict[str, List[Team]]:
        divisions = {'A': [], 'B': [], 'C': [], 'D': [], 'E': [], 'F': []}
        for team_data in initial_data['teams']:
            if team_data['id'] != self.current_team_id:
                # Criar os jogadores do time
                players = build_players(team_data['players'])

                # Verificar se o time tem o mínimo de jogadores por posição
                position_counts = {
                    "Goleiro": 0,
                    "Zagueiro": 0,
                    "Meio Campo": 0,
                    "Atacante": 0
                }

                for player in players:
                    if player.position in position_counts:
                        position_counts[player.position] += 1

                # O elenco inicial tem um goleiro; as demais posições precisam
                # de pelo menos dois jogadores.
                if (position_counts["Goleiro"] < 1
                        or position_counts["Zagueiro"] < 2
                        or position_counts["Meio Campo"] < 2
                        or position_counts["Atacante"] < 2):
                    print(
                        f"Time {team_data['name']} não tem o mínimo de jogadores por posição!"
                    )
                    print(f"Posições atuais: {position_counts}")

                    # Ajustar posições para garantir o mínimo
                    available_players = [
                        p for p in players
                        if p.position not in position_counts.keys()
                    ]

                    # Primeiro, atribuir os jogadores sem posição definida
                    for player in available_players:
                        # Encontrar a posição com menos jogadores
                        pos_list = list(position_counts.items())
                        pos_list.sort(
                            key=lambda x: x[1])  # Ordenar por quantidade
                        min_pos = pos_list[0][0]  # Posição com menos jogadores

                        player.position = min_pos
                        position_counts[min_pos] += 1

                    # Se ainda faltam jogadores em alguma posição, reajustar alguns jogadores
                    for pos, count in list(position_counts.items()):
                        while count < 2:
                            # Encontrar a posição com mais jogadores
                            pos_list = list(position_counts.items())
                            pos_list.sort(
                                key=lambda x: x[1], reverse=True
                            )  # Ordenar por quantidade (decrescente)
                            max_pos = pos_list[0][
                                0]  # Posição com mais jogadores

                            if position_counts[
                                    max_pos] > 2:  # Só reajusta se tiver mais que o mínimo
                                # Encontrar um jogador dessa posição para mudar
                                for player in players:
                                    if player.position == max_pos:
                                        player.position = pos
                                        position_counts[max_pos] -= 1
                                        position_counts[pos] += 1
                                        count += 1
                                        break
                            else:
                                # Se não tiver posição com mais de 2, não tem como equilibrar
                                break

                team = Team(name=team_data['name'],
                            division=team_data['division'],
                            players=players,
                            coach=Coach(**team_data['coach']),
                            money=team_data['initial_money'],
                            stadium_level=1,
                            training_level=1,
                            fan_satisfaction=50,
                            morale=50)
                self._ensure_starters(team)
                divisions[team_data['division']].append(team)
        return divisions

    def _setup_extra_teams(self, initial_data: Dict) -> List[Team]:
        extra_teams = []

        for team_data in initial_data.get('extra_teams', []):
            # Criar os jogadores do time
            players = build_players(team_data['players'])

            # Verificar se o time tem o mínimo de jogadores por posição
            position_counts = {
                "Goleiro": 0,
                "Zagueiro": 0,
                "Meio Campo": 0,
                "Atacante": 0
            }

            for player in players:
                if player.position in position_counts:
                    position_counts[player.position] += 1

            # O elenco inicial tem um goleiro; as demais posições precisam de
            # pelo menos dois jogadores.
            if (position_counts["Goleiro"] < 1
                    or position_counts["Zagueiro"] < 2
                    or position_counts["Meio Campo"] < 2
                    or position_counts["Atacante"] < 2):
                print(
                    f"Time extra {team_data['name']} não tem o mínimo de jogadores por posição!"
                )
                print(f"Posições atuais: {position_counts}")

                # Ajustar posições para garantir o mínimo
                available_players = [
                    p for p in players
                    if p.position not in position_counts.keys()
                ]

                # Primeiro, atribuir os jogadores sem posição definida
                for player in available_players:
                    # Encontrar a posição com menos jogadores
                    pos_list = list(position_counts.items())
                    pos_list.sort(key=lambda x: x[1])  # Ordenar por quantidade
                    min_pos = pos_list[0][0]  # Posição com menos jogadores

                    player.position = min_pos
                    position_counts[min_pos] += 1

                # Se ainda faltam jogadores em alguma posição, reajustar alguns jogadores
                for pos, count in list(position_counts.items()):
                    while count < 2:
                        # Encontrar a posição com mais jogadores
                        pos_list = list(position_counts.items())
                        pos_list.sort(key=lambda x: x[1], reverse=True
                                      )  # Ordenar por quantidade (decrescente)
                        max_pos = pos_list[0][0]  # Posição com mais jogadores

                        if position_counts[
                                max_pos] > 2:  # Só reajusta se tiver mais que o mínimo
                            # Encontrar um jogador dessa posição para mudar
                            for player in players:
                                if player.position == max_pos:
                                    player.position = pos
                                    position_counts[max_pos] -= 1
                                    position_counts[pos] += 1
                                    count += 1
                                    break
                        else:
                            # Se não tiver posição com mais de 2, não tem como equilibrar
                            break

            team = Team(name=team_data['name'],
                        division='extra',
                        players=players,
                        coach=Coach(**team_data.get(
                            'coach', {
                                'name': 'Sem Treinador',
                                'experience': 1,
                                'style': 'Equilibrado',
                                'salary': 0
                            })),
                        money=team_data['initial_money'],
                        stadium_level=1,
                        training_level=1,
                        fan_satisfaction=50,
                        morale=50)
            self._ensure_starters(team)
            extra_teams.append(team)

        return extra_teams

    def is_transfer_window_open(self) -> bool:
        """Verifica se alguma janela de transferência está aberta"""
        return (self.first_window_start <= self.current_round <=
                self.first_window_end or self.second_window_start <=
                self.current_round <= self.second_window_end)

    def get_transfer_window_status(self) -> str:
        """Retorna o status atual da janela de transferências"""
        if self.first_window_start <= self.current_round <= self.first_window_end:
            return f"Primeira janela de transferências aberta (Rodada {self.current_round + 1})"
        elif self.second_window_start <= self.current_round <= self.second_window_end:
            return f"Segunda janela de transferências aberta (Rodada {self.current_round + 1})"
        elif self.current_round < self.first_window_start:
            return "Janela de transferências abre na primeira rodada"
        elif self.current_round < self.second_window_start:
            return f"Próxima janela de transferências abre na rodada {self.second_window_start + 1}"
        else:
            return "Janela de transferências fechada"

    def get_match_history(self,
                          team_name: Optional[str] = None,
                          limit: int = 10) -> List[MatchRecord]:
        """Retorna o histórico de partidas, opcionalmente filtrado por time
        
        Args:
            team_name: Nome do time para filtrar partidas (opcional)
            limit: Número máximo de partidas para retornar
            
        Returns:
            Lista de MatchRecord, ordenada do mais recente para o mais antigo
        """
        # Filtrar partidas do time específico, se solicitado
        if team_name:
            filtered_history = [
                match for match in self.match_history
                if match.home_team == team_name or match.away_team == team_name
            ]
        else:
            filtered_history = self.match_history.copy()

        # Ordenar do mais recente para o mais antigo
        sorted_history = sorted(filtered_history,
                                key=lambda m: (m.season, m.round),
                                reverse=True)

        # Limitar o número de partidas retornadas
        return sorted_history[:limit]

    def get_player_stats(self,
                         team_name: Optional[str] = None) -> Dict[str, Dict]:
        """Retorna estatísticas acumuladas dos jogadores
        
        Args:
            team_name: Nome do time para filtrar jogadores (opcional)
            
        Returns:
            Dicionário com estatísticas dos jogadores
        """
        player_stats = {}

        # Obter todos os jogadores do time especificado ou de todos os times
        if team_name:
            # Apenas jogadores do time especificado
            for team in self.division_teams.get(self.current_team.division,
                                                []):
                if team.name == team_name:
                    for player in team.players:
                        player_stats[player.pid] = {
                            "pid": player.pid,
                            "name": player.name,
                            "team": team.name,
                            "position": player.position,
                            "strength": player.strength,
                            "age": player.age,
                            "happiness": player.happiness,
                            "coach_trust": player.coach_trust,
                            "matches_played": player.matches_played,
                            "goals": player.goals_scored,
                            "assists": player.assists,
                            "yellow_cards": player.yellow_cards,
                            "red_cards": player.red_cards,
                            "time_at_club": player.time_at_club
                        }
        else:
            # Todos os jogadores de todas as divisões
            for division in self.division_teams.values():
                for team in division:
                    for player in team.players:
                        player_stats[player.pid] = {
                            "pid": player.pid,
                            "name": player.name,
                            "team": team.name,
                            "position": player.position,
                            "strength": player.strength,
                            "age": player.age,
                            "happiness": player.happiness,
                            "coach_trust": player.coach_trust,
                            "matches_played": player.matches_played,
                            "goals": player.goals_scored,
                            "assists": player.assists,
                            "yellow_cards": player.yellow_cards,
                            "red_cards": player.red_cards,
                            "time_at_club": player.time_at_club
                        }

        return player_stats

    def generate_fixtures(self):
        """Gera a tabela completa (turno + returno) para TODAS as 6 divisões.

        Estrutura: fixtures_by_division = {div: [rodada0, rodada1, ...]} onde
        cada rodada é uma lista de partidas (home, away). Cada time joga
        exatamente uma partida por rodada."""

        # Limpar fixtures anteriores
        self.fixtures_by_division = {}
        self.fixtures = []

        # Gerar fixtures para cada divisão
        for division_name in ['A', 'B', 'C', 'D', 'E', 'F']:
            teams = self.division_teams.get(division_name, [])

            # Garantir que o time do jogador esteja na lista da divisão correta
            if (division_name == self.current_team.division
                    and all(t.name != self.current_team.name for t in teams)):
                teams = teams + [self.current_team]

            total_teams = len(teams)
            if total_teams < 2:
                continue  # Pula divisões vazias

            # Se número ímpar de times, adicionar um "bye" (descanso)
            if total_teams % 2 == 1:
                teams = teams + [None]
                total_teams += 1

            # Algoritmo de Round-Robin (método de rotação)
            half = total_teams // 2
            team_indices = list(range(total_teams))

            first_leg_rounds = []
            for _ in range(total_teams - 1):
                round_fixtures = []
                for i in range(half):
                    team1 = teams[team_indices[i]]
                    team2 = teams[team_indices[total_teams - 1 - i]]
                    if team1 is not None and team2 is not None:
                        round_fixtures.append((team1, team2))

                random.shuffle(round_fixtures)
                first_leg_rounds.append(round_fixtures)

                # Rotacionar para a próxima rodada (mantém o primeiro time fixo)
                team_indices = [team_indices[0]] + [team_indices[-1]
                                                    ] + team_indices[1:-1]

            # Returno: mesmas rodadas com mando invertido
            return_leg_rounds = [[(away, home) for home, away in rnd]
                                 for rnd in first_leg_rounds]

            self.fixtures_by_division[
                division_name] = first_leg_rounds + return_leg_rounds

    def get_next_match(self) -> Optional[Tuple[Team, Team]]:
        """Retorna a partida do time do jogador na rodada atual (sem remover)."""
        rounds = self.fixtures_by_division.get(self.current_team.division, [])
        if self.current_round >= len(rounds):
            return None  # Season is over

        for match in rounds[self.current_round]:
            t1, t2 = match
            if t1.name == self.current_team.name or t2.name == self.current_team.name:
                return match

        # Se não encontrar uma partida para o time do jogador
        return None

    def check_achievements(self) -> List[Achievement]:
        """Verifica e desbloqueia conquistas com base no estado atual do jogo"""
        newly_unlocked = []

        # Verificar se é primeira partida
        if self.current_round == 1 and not self.manager.has_achievement(
                "first_match"):
            achievement = self._available_achievements["first_match"]
            if self.manager.unlock_achievement(achievement):
                newly_unlocked.append(achievement)

        # Verificar primeira transferência
        if not self.manager.has_achievement("first_transfer"):
            achievement = self._available_achievements["first_transfer"]
            if self.manager.unlock_achievement(achievement):
                newly_unlocked.append(achievement)

        # Verificar upgrade de estádio
        if self.current_team.stadium_level > 1 and not self.manager.has_achievement(
                "stadium_upgrade"):
            achievement = self._available_achievements["stadium_upgrade"]
            if self.manager.unlock_achievement(achievement):
                newly_unlocked.append(achievement)

        # Verificar upgrade de centro de treinamento
        if self.current_team.training_level > 1 and not self.manager.has_achievement(
                "training_upgrade"):
            achievement = self._available_achievements["training_upgrade"]
            if self.manager.unlock_achievement(achievement):
                newly_unlocked.append(achievement)

        # Verificar primeira vitória
        if self.current_team.wins > 0 and not self.manager.has_achievement(
                "first_win"):
            achievement = self._available_achievements["first_win"]
            if self.manager.unlock_achievement(achievement):
                newly_unlocked.append(achievement)

        # Verificar primeira temporada completa
        if self.seasons_played >= 1 and not self.manager.has_achievement(
                "first_season"):
            achievement = self._available_achievements["first_season"]
            if self.manager.unlock_achievement(achievement):
                newly_unlocked.append(achievement)

        # Verificar promoção
        if self.manager.promotions > 0 and not self.manager.has_achievement(
                "promotion"):
            achievement = self._available_achievements["promotion"]
            if self.manager.unlock_achievement(achievement):
                newly_unlocked.append(achievement)

        # Verificar campeonato
        if self.manager.trophies > 0 and not self.manager.has_achievement(
                "champion"):
            achievement = self._available_achievements["champion"]
            if self.manager.unlock_achievement(achievement):
                newly_unlocked.append(achievement)

        # Verificar mídia
        if self.current_team.media_rating >= 80 and not self.manager.has_achievement(
                "media_star"):
            achievement = self._available_achievements["media_star"]
            if self.manager.unlock_achievement(achievement):
                newly_unlocked.append(achievement)

        # Verificar Série A
        if self.current_team.division == 'A' and not self.manager.has_achievement(
                "serie_a"):
            achievement = self._available_achievements["serie_a"]
            if self.manager.unlock_achievement(achievement):
                newly_unlocked.append(achievement)

        # Verificar Invencível
        if (self.current_round >= self.total_rounds
                and self.current_team.losses == 0
                and self.current_team.matches_played >= self.total_rounds
                and not self.manager.has_achievement("invincible")):
            achievement = self._available_achievements["invincible"]
            if self.manager.unlock_achievement(achievement):
                newly_unlocked.append(achievement)

        # Retornar conquistas recém-desbloqueadas para exibição
        return newly_unlocked

    def simulate_match(self) -> Dict:
        """Simulate a match and return the result with detailed events"""
        # Pegar a partida do time do jogador
        match = self.get_next_match()
        if not match:
            return {"error": "Season is over"}

        # Simular todos os jogos desta rodada de todas as divisões
        all_round_results = self._simulate_all_division_matches(match)
        current_round_results = all_round_results.get(
            self.current_team.division, [])

        # Guardar os resultados para acessar em outros métodos
        self.current_round_results = current_round_results

        # Agora processar especificamente a partida do jogador
        home_team, away_team = match
        is_player_team = home_team.name == self.current_team.name or away_team.name == self.current_team.name

        # Calcular forças dos times
        # Fator de química e confiança
        home_coach_trust = sum(p.coach_trust for p in home_team.players) / len(
            home_team.players) if home_team.players else 5
        away_coach_trust = sum(p.coach_trust for p in away_team.players) / len(
            away_team.players) if away_team.players else 5

        # Calcular a força base da equipe usando APENAS titulares:
        # - Força dos jogadores (starters only)
        # - Moral da equipe
        # - Nível de química (entrosamento)
        # - Confiança média no técnico
        home_starters = [p for p in home_team.players if p.is_starter]
        away_starters = [p for p in away_team.players if p.is_starter]
        home_coach_trust = sum(p.coach_trust for p in home_starters) / len(
            home_starters) if home_starters else 5
        away_coach_trust = sum(p.coach_trust for p in away_starters) / len(
            away_starters) if away_starters else 5
        home_happiness = sum(p.happiness for p in home_starters) / len(
            home_starters) if home_starters else 3
        away_happiness = sum(p.happiness for p in away_starters) / len(
            away_starters) if away_starters else 3
        
        home_strength = (sum(p.strength for p in home_starters) *
                         (home_team.morale / 50) * (home_team.chemistry / 5) *
                          (home_coach_trust / 5) *
                          (0.88 + home_happiness * 0.04)
                          ) if home_starters else 1
        away_strength = (sum(p.strength for p in away_starters) *
                         (away_team.morale / 50) * (away_team.chemistry / 5) *
                          (away_coach_trust / 5) *
                          (0.88 + away_happiness * 0.04)
                          ) if away_starters else 1

        # Vantagem de jogar em casa
        home_strength *= 1.2

        # Referee bias
        referee_bias = random.randint(-20, 20) if is_player_team else 0
        if home_team.name == self.current_team.name:
            home_strength += referee_bias
        elif away_team.name == self.current_team.name:
            away_strength += referee_bias

        # Calcular acréscimos com base no estilo do árbitro
        # Quanto mais alto o valor absoluto do referee_bias, mais acréscimos
        stoppage_time = random.randint(1, 5)
        if abs(referee_bias) > 10:
            stoppage_time += random.randint(
                1,
                3)  # Árbitros mais tendenciosos tendem a dar mais acréscimos

        # Duração total da partida (90 minutos + acréscimos)
        total_minutes = 90 + stoppage_time

        # Definir evento de intervalo
        half_time_minute = 45
        has_half_time_break = False

        # Definir substituições do intervalo (somente para times controlados pelo jogador)
        half_time_substitutions = {"home": [], "away": []}

        # Initialize events list
        events = []
        events.append({
            "minute": 0,
            "type": "whistle",
            "description": "Início de jogo!"
        })

        # Simulate match events
        score = [0, 0]
        yellow_cards = {"home": set(), "away": set()}
        red_cards = {"home": set(), "away": set()}

        # Generate possible goal minutes
        goal_minutes = []
        total_goals = max(1, min(7, int(
            (home_strength + away_strength) / 100)))

        # Distribuir gols também nos acréscimos
        goal_minutes = sorted(
            random.sample(range(1, total_minutes), total_goals))

        # Generate card minutes
        card_minutes = sorted(
            random.sample(range(1, total_minutes), random.randint(2, 5)))
        situation_candidates = [
            minute for minute in range(1, total_minutes)
            if minute not in goal_minutes
            and minute not in card_minutes
            and minute != half_time_minute
        ]
        situation_minutes = sorted(
            random.sample(
                situation_candidates,
                min(len(situation_candidates), random.randint(4, 7)),
            ))

        # Variável para acompanhar o último minuto mostrado
        last_minute_display = "0"

        # Simulate each minute
        for minute in range(1, total_minutes + 1):
            # Formatar o minuto para exibição em acréscimos
            if minute <= 90:
                display_minute = str(minute)
            else:
                display_minute = f"90+{minute - 90}"

            last_minute_display = display_minute

            # Check for half-time
            if minute == half_time_minute:
                events.append({
                    "minute":
                    display_minute,
                    "type":
                    "whistle",
                    "description":
                    "Apito para o intervalo! Os times vão para os vestiários."
                })
                has_half_time_break = True

                # Não interromper o jogo para substituições
                # As substituições são feitas automaticamente pelo técnico
                continue

            # Check for second half start
            if minute == half_time_minute + 1 and has_half_time_break:
                events.append({
                    "minute": display_minute,
                    "type": "whistle",
                    "description": "Início do segundo tempo!"
                })

            # Mostrar tempo de acréscimo quando começa
            if minute == 90:
                events.append({
                    "minute":
                    display_minute,
                    "type":
                    "stoppage-time",
                    "description":
                    f"O árbitro indica {stoppage_time} minutos de acréscimo!"
                })

            # Check for goals
            if minute in goal_minutes:
                # Determine scoring team based on relative strength
                is_home_goal = random.random() < (
                    home_strength / (home_strength + away_strength))
                # Atualizar estatísticas de jogadores de acordo com o evento de gol
                if is_home_goal:
                    score[0] += 1
                    # Selecionar jogador aleatório para marcar gol
                    scorer = random.choice(home_starters)
                    # Atualizar estatísticas do jogador
                    scorer.goals_scored += 1

                    # Escolher um assistente, se possível
                    other_players = [
                        p for p in home_starters if p.pid != scorer.pid
                    ]
                    if other_players:
                        assister = random.choice(other_players)
                        assister.assists += 1

                    events.append({
                        "minute":
                        display_minute,
                        "type":
                        "goal",
                        "score": [score[0], score[1]],
                        "description":
                        f"GOL! {scorer.name} marca para {home_team.name}! {home_team.name} {score[0]} x {score[1]} {away_team.name}"
                    })
                else:
                    score[1] += 1
                    # Selecionar jogador aleatório para marcar gol
                    scorer = random.choice(away_starters)
                    # Atualizar estatísticas do jogador
                    scorer.goals_scored += 1

                    # Escolher um assistente, se possível
                    other_players = [
                        p for p in away_starters if p.pid != scorer.pid
                    ]
                    if other_players:
                        assister = random.choice(other_players)
                        assister.assists += 1

                    events.append({
                        "minute":
                        display_minute,
                        "type":
                        "goal",
                        "score": [score[0], score[1]],
                        "description":
                        f"GOL! {scorer.name} marca para {away_team.name}! {home_team.name} {score[0]} x {score[1]} {away_team.name}"
                    })

            # Check for cards
            if minute in card_minutes:
                # Determine team to receive card
                is_home_card = random.random() < 0.5
                team = home_team if is_home_card else away_team
                side = 'home' if is_home_card else 'away'
                eligible_players = [
                    p for p in (home_starters if is_home_card else away_starters)
                    if p.pid not in yellow_cards[side]
                    and p.pid not in red_cards[side]
                ]
                if not eligible_players:
                    continue
                player = random.choice(eligible_players)

                # Determine card type
                if player.pid in yellow_cards[side]:
                    # Second yellow = red
                    red_cards[side].add(player.pid)
                    # Atualizar estatísticas de cartões vermelhos para o jogador
                    player.red_cards += 1
                    events.append({
                        "minute":
                        display_minute,
                        "type":
                        "red-card",
                        "description":
                        f"CARTÃO VERMELHO! {player.name} ({team.name}) recebe o segundo amarelo e é expulso!"
                    })
                else:
                    yellow_cards[side].add(player.pid)
                    # Atualizar estatísticas de cartões amarelos para o jogador
                    player.yellow_cards += 1
                    events.append({
                        "minute":
                        display_minute,
                        "type":
                        "yellow-card",
                        "description":
                        f"CARTÃO AMARELO para {player.name} ({team.name})"
                    })

            # Exibir outras situações para que o acompanhamento não fique
            # limitado a gols e cartões.
            if minute in situation_minutes:
                is_home_situation = random.random() < 0.5
                team = home_team if is_home_situation else away_team
                starters = home_starters if is_home_situation else away_starters
                player = random.choice(starters)
                if random.random() < 0.6:
                    events.append({
                        "minute": display_minute,
                        "type": "chance",
                        "description":
                        f"CHANCE! {player.name} ({team.name}) quase marca.",
                    })
                else:
                    events.append({
                        "minute": display_minute,
                        "type": "foul",
                        "description":
                        f"FALTA de {player.name} ({team.name}).",
                    })

        # Add final whistle
        final_minute = f"90+{stoppage_time}" if stoppage_time > 0 else "90"
        events.append({
            "minute": final_minute,
            "type": "whistle",
            "description": "Fim de jogo!"
        })

        # Update match stats
        self._update_match_stats(home_team, away_team, score)

        # Process automatic transfers between AI teams
        if not is_player_team and self.is_transfer_window_open():
            self._process_ai_transfers(home_team, away_team)

        # Atualiza a rodada atual
        self.current_round += 1
        self.is_return_leg = self.current_round >= (self.total_rounds // 2)

        match_result = {
            'home_team': home_team.name,
            'away_team': away_team.name,
            'score': score,
            'referee_bias': referee_bias if is_player_team else 0,
            'events': events,
            'current_round_results':
            current_round_results  # Incluir os resultados de outras partidas
        }

        # Coletar estatísticas dos jogadores para armazenar no histórico
        player_stats = {}
        # Estatísticas dos jogadores do time da casa
        for player in [p for p in home_team.players if p.is_starter]:
            player.matches_played += 1
            player_stats[player.pid] = {
                "pid": player.pid,
                "name": player.name,
                "goals": player.goals_scored,
                "assists": player.assists,
                "yellow_cards": player.yellow_cards,
                "red_cards": player.red_cards,
                "team": home_team.name,
                "position": player.position
            }

        # Estatísticas dos jogadores do time visitante
        for player in [p for p in away_team.players if p.is_starter]:
            player.matches_played += 1
            player_stats[player.pid] = {
                "pid": player.pid,
                "name": player.name,
                "goals": player.goals_scored,
                "assists": player.assists,
                "yellow_cards": player.yellow_cards,
                "red_cards": player.red_cards,
                "team": away_team.name,
                "position": player.position
            }

        if is_player_team:
            controlled_team = (home_team
                               if home_team.name == self.current_team.name
                               else away_team)
            development = self._develop_team_after_match(controlled_team)
            if development:
                match_result["player_development"] = development

        # Criar registro da partida para o histórico
        match_record = MatchRecord(
            home_team=home_team.name,
            away_team=away_team.name,
            score=(score[0], score[1]),
            date=datetime.now(),
            division=home_team.
            division,  # Assumindo que ambos os times estão na mesma divisão
            round=self.current_round,
            season=self.seasons_played,
            player_stats=player_stats,
            events=events)

        # Adicionar a partida ao histórico
        self.match_history.append(match_record)

        # Gerar notícias após a partida
        home_team.generate_media_news(match_result)
        away_team.generate_media_news(match_result)

        # Verificar conquistas após a partida, mas não mostrar durante o jogo
        # Apenas atualizar o manager internamente
        if is_player_team:
            self.check_achievements()

        # Não adiciona conquistas ao resultado da partida
        # Elas serão mostradas na área de gerenciamento de equipes

        return match_result

    def _update_match_stats(self, home_team: Team, away_team: Team,
                            score: List[int]):
        """Update team statistics after a match"""
        home_team.matches_played += 1
        away_team.matches_played += 1

        # Aumentar o tempo de clube para todos os jogadores
        for player in [p for p in home_team.players if p.is_starter]:
            player.time_at_club += 1
        for player in [p for p in away_team.players if p.is_starter]:
            player.time_at_club += 1

        # Atualizar estatísticas baseadas no resultado
        if score[0] > score[1]:  # Home win
            home_team.points += 3  # Vitória = 3 pontos (regra do campeonato brasileiro)
            home_team.wins += 1
            away_team.losses += 1
            home_team.morale = min(100, home_team.morale + 5)
            away_team.morale = max(0, away_team.morale - 5)

        elif score[0] < score[1]:  # Away win
            away_team.points += 3  # Vitória = 3 pontos
            away_team.wins += 1
            home_team.losses += 1
            away_team.morale = min(100, away_team.morale + 5)
            home_team.morale = max(0, home_team.morale - 5)

        else:  # Draw
            home_team.points += 1  # Empate = 1 ponto
            away_team.points += 1  # Empate = 1 ponto
            home_team.draws += 1
            away_team.draws += 1

            # Pequeno ajuste de moral em caso de empate
            home_team.morale = min(100, home_team.morale + 2)
            away_team.morale = min(100, away_team.morale + 2)

        home_outcome = True if score[0] > score[1] else (
            False if score[0] < score[1] else None)
        away_outcome = True if score[1] > score[0] else (
            False if score[1] < score[0] else None)
        self._adjust_coach_trust(home_team, home_outcome)
        self._adjust_coach_trust(away_team, away_outcome)
        self._adjust_player_happiness(home_team, home_outcome)
        self._adjust_player_happiness(away_team, away_outcome)
        self._adjust_fan_satisfaction(home_team, home_outcome)
        self._adjust_fan_satisfaction(away_team, away_outcome)

        # Recalcular o nível de entrosamento dos times
        home_team.calculate_chemistry()
        away_team.calculate_chemistry()

        # Sincronizar as mudanças com as equipes nas divisões
        self._sync_team_updates(home_team)
        self._sync_team_updates(away_team)

    def _adjust_fan_satisfaction(self, team: Team,
                                 outcome: Optional[bool]) -> None:
        """Atualiza a satisfação com base em resultados e ambiente do clube."""
        if outcome is True:
            change = 5
        elif outcome is False:
            change = -5
        else:
            change = 1

        # Moral e felicidade tornam a reação um pouco mais forte, sem
        # substituírem o resultado da partida como principal fator.
        if team.morale >= 70:
            change += 1
        elif team.morale <= 30:
            change -= 1

        avg_happiness = team._average_player_happiness()
        if avg_happiness >= 4:
            change += 1
        elif avg_happiness <= 2:
            change -= 1

        team.fan_satisfaction = max(0, min(100, team.fan_satisfaction + change))

    def _adjust_player_happiness(self, team: Team, won: Optional[bool]):
        """Atualiza felicidade conforme resultado e participação na equipe."""
        for player in team.players:
            change = 0
            if won is True:
                change = 1 if player.is_starter else 0
            elif won is False:
                change = -1
            elif not player.is_starter and player.coach_trust <= 3:
                change = -1

            # Relações muito boas amortecem uma derrota; relações ruins tornam
            # a reserva mais sensível a longos períodos fora do time.
            if player.coach_trust >= 8 and won is False:
                change += 1
            if player.coach_trust <= 3 and not player.is_starter:
                change -= 1

            player.happiness = max(MIN_HAPPINESS,
                                   min(MAX_HAPPINESS,
                                       player.happiness + change))

    def _develop_team_after_match(self, team: Team) -> List[Dict]:
        """Aplica evolução/declínio gradual após uma partida."""
        changes = []
        for player in team.players:
            if player.matches_played <= 0:
                continue

            delta = 0
            if player.age <= 23:
                # Jovens evoluem mais rápido, especialmente com um CT melhor.
                interval = max(2, 6 - team.training_level)
                if player.matches_played % interval == 0:
                    delta = 1
            elif player.age <= 29:
                interval = max(5, 9 - team.training_level)
                if player.matches_played % interval == 0:
                    delta = 1
            elif player.age >= 34 and player.matches_played % 10 == 0:
                delta = -1

            if not delta:
                continue

            old_strength = player.strength
            player.strength = max(1, min(99, player.strength + delta))
            if player.strength != old_strength:
                changes.append({
                    "name": player.name,
                    "pid": player.pid,
                    "delta": player.strength - old_strength,
                    "strength": player.strength,
                })
        return changes

    def _perform_auto_substitutions(self, team: Team):
        """Realiza substituições automáticas baseadas no estilo do técnico"""
        # Implementar lógica de substituição baseada no estilo do técnico
        # Baseado no substitution_style do técnico:
        # - "Ofensivo": Substitui zagueiros por atacantes
        # - "Defensivo": Substitui atacantes por zagueiros
        # - "Balanceado": Mantém o equilíbrio de posições

        # Exemplo simples: apenas um placeholder para a lógica de substituição automática
        pass

    def _adjust_coach_trust(self, team: Team, won: Optional[bool]):
        """Ajusta a confiança dos jogadores no técnico com base no resultado da partida"""
        if won is True:  # Vitória
            # Aumentar confiança de todos os jogadores no técnico (1-10)
            for player in team.players:
                # Jogadores com personalidade "Cordeiro" confiam mais facilmente
                if player.personality == "Cordeiro":
                    player.coach_trust = min(
                        10, player.coach_trust + random.randint(1, 2))
                else:
                    player.coach_trust = min(
                        10, player.coach_trust + random.randint(0, 1))

        elif won is False:  # Derrota
            # Diminuir confiança dos jogadores no técnico
            for player in team.players:
                # Jogadores com personalidade "Agressivo" perdem confiança mais facilmente
                if player.personality == "Agressivo":
                    player.coach_trust = max(
                        1, player.coach_trust - random.randint(1, 2))
                else:
                    player.coach_trust = max(
                        1, player.coach_trust - random.randint(0, 1))

        else:  # Empate
            # Efeito misto na confiança
            for player in team.players:
                if player.personality == "Caótico":
                    # Jogadores caóticos podem ter qualquer reação
                    player.coach_trust = max(
                        1, min(10, player.coach_trust + random.randint(-1, 1)))
                elif random.random() > 0.5:  # 50% de chance
                    player.coach_trust = min(10, player.coach_trust + 1)
                else:
                    player.coach_trust = max(1, player.coach_trust - 1)

    def _simulate_all_division_matches(
            self, player_match: Tuple[Team, Team]) -> Dict[str, List[Dict]]:
        """Simula TODOS os jogos de TODAS as 6 divisões simultaneamente
        
        Args:
            player_match: A partida do jogador, que não será simulada aqui
        
        Returns:
            Dict[str, List[Dict]]: Resultados organizados por divisão {'A': [results], 'B': [results], ...}
        """
        all_results = {'A': [], 'B': [], 'C': [], 'D': [], 'E': [], 'F': []}

        # Preservar a partida do jogador para simular separadamente
        player_teams = {player_match[0].name, player_match[1].name}

        # Simular jogos de cada divisão (apenas a rodada atual)
        for division_name in ['A', 'B', 'C', 'D', 'E', 'F']:
            division_rounds = self.fixtures_by_division.get(division_name, [])

            if self.current_round >= len(division_rounds):
                continue  # Pula divisões sem fixtures nesta rodada

            # Simular cada partida da rodada atual da divisão
            for home_team, away_team in division_rounds[self.current_round]:
                # Se for a partida do jogador, pula (será simulada detalhadamente depois)
                if home_team.name in player_teams or away_team.name in player_teams:
                    continue

                # Simular uma partida básica
                home_starters = [p for p in home_team.players if p.is_starter]
                away_starters = [p for p in away_team.players if p.is_starter]
                home_strength = sum(
                    p.strength
                    for p in home_starters) if home_starters else 50
                away_strength = sum(
                    p.strength
                    for p in away_starters) if away_starters else 50

                # Vantagem de jogar em casa
                home_strength *= 1.2

                # Determinar o resultado
                total_strength = home_strength + away_strength

                # Probabilidade de vitória em casa
                home_win_prob = home_strength / total_strength if total_strength > 0 else 0.5

                # Calcular o resultado
                r = random.random()
                if r < home_win_prob - 0.25:
                    # Vitória do time da casa
                    goals_home = random.randint(1, 3)
                    goals_away = random.randint(0, max(0, goals_home - 1))
                elif r < home_win_prob + 0.25:  # 25% de chance de empate
                    # Empate
                    goals = random.randint(0, 2)
                    goals_home = goals
                    goals_away = goals
                else:
                    # Vitória do time visitante
                    goals_away = random.randint(1, 3)
                    goals_home = random.randint(0, max(0, goals_away - 1))

                # Atualizar estatísticas
                self._update_match_stats(home_team, away_team,
                                         [goals_home, goals_away])

                # Registrar o resultado
                match_result = {
                    'home_team': home_team.name,
                    'away_team': away_team.name,
                    'score': [goals_home, goals_away],
                    'division': division_name
                }
                all_results[division_name].append(match_result)

        return all_results

    def _sync_team_updates(self, team: Team):
        """Sincroniza as atualizações de uma equipe com as divisões
        Isso garante que as mudanças feitas em um objeto de equipe sejam 
        refletidas corretamente na tabela do campeonato"""
        # Encontrar e atualizar a equipe na sua divisão
        if team.name == self.current_team.name:
            # Se for o time do jogador, atualizar self.current_team
            self.current_team = team

        # Atualizar nas divisões
        for div, teams in self.division_teams.items():
            for i, t in enumerate(teams):
                if t.name == team.name:
                    # Substituir a equipe na lista
                    self.division_teams[div][i] = team
                    return

    def _process_ai_transfers(self, team1: Team, team2: Team):
        """Process automatic transfers between AI teams"""
        if random.random() < 0.1:  # 10% chance of transfer after match
            better_team = team1 if team1.get_performance_rating(
            ) > team2.get_performance_rating() else team2
            worse_team = team2 if better_team == team1 else team1

            # Try to transfer a random player
            if (worse_team.players and better_team.players
                    and better_team.has_roster_capacity()):
                player = random.choice(worse_team.players)
                transfer_fee = self.calculate_transfer_fee(player)

                if better_team.can_afford_player(player.salary, transfer_fee):
                    worse_team.players.remove(player)
                    better_team.players.append(player)
                    worse_team.money += transfer_fee
                    better_team.money -= transfer_fee

                    # Sincronizar atualizações
                    self._sync_team_updates(better_team)
                    self._sync_team_updates(worse_team)

    @staticmethod
    def calculate_transfer_fee(player: Player) -> int:
        """Return the authoritative transfer fee for a player."""
        transfer_fee = player.strength * 100000 + (player.salary * 12)
        if player.is_special:
            transfer_fee *= 1.5
        return int(transfer_fee)

    def get_available_players(self) -> List[Tuple[Player, Team, int]]:
        """Returns list of (player, team, transfer_fee) tuples available for transfer"""
        if not self.is_transfer_window_open():
            return []

        available_players = []
        for division in self.division_teams.values():
            for team in division:
                if team.name != self.current_team.name:
                    for player in team.players:
                        available_players.append(
                            (player, team, self.calculate_transfer_fee(player)))
        return available_players

    def refresh_transfer_rumors(self, limit: int = 5) -> List[Dict]:
        """Atualiza especulações com jogadores realmente disponíveis.

        Os rumores são mantidos no estado da equipe. Assim, a página não
        troca de jogadores a cada GET e o mesmo save apresenta o mesmo painel.
        """
        if not self.is_transfer_window_open():
            # O histórico fica salvo, mas não deve ser apresentado como
            # mercado atual quando a janela estiver fechada.
            return []

        available = self.get_available_players()
        available_by_pid = {
            player.pid: (player, seller, fee)
            for player, seller, fee in available
        }
        existing = [
            rumor for rumor in self.current_team.transfer_rumors
            if rumor.get("player_pid") in available_by_pid
        ]
        existing_pids = {rumor.get("player_pid") for rumor in existing}

        candidate_teams = [
            team for teams in self.division_teams.values() for team in teams
            if team.name != self.current_team.name
            and team.has_roster_capacity()
        ]
        candidate_teams.sort(key=lambda team: team.name)

        for player, seller, fee in available:
            if len(existing) >= limit:
                break
            if player.pid in existing_pids:
                continue

            destinations = [self.current_team.name]
            for destination in candidate_teams:
                if destination.name not in (seller.name, self.current_team.name):
                    destinations.append(destination.name)
                if len(destinations) >= 3:
                    break

            # A força maior e uma janela aberta tornam o rumor mais provável;
            # a variação estável evita mudar o nível em cada carregamento.
            seed = f"{self.seasons_played}:{self.current_round}:{player.pid}"
            rumor_rng = random.Random(seed)
            confidence = 35 + min(35, player.strength // 2)
            confidence += rumor_rng.randint(-5, 5)
            confidence = max(25, min(85, confidence))
            if confidence >= 65:
                confidence_label = "Alta"
            elif confidence >= 45:
                confidence_label = "Média"
            else:
                confidence_label = "Baixa"

            existing.append({
                "player_pid": player.pid,
                "player_name": player.name,
                "player_position": player.position,
                "current_team": seller.name,
                "transfer_fee": fee,
                "possible_destinations": destinations,
                "confidence": confidence,
                "confidence_label": confidence_label,
                "headline": (
                    f"{player.name} entra no radar de {self.current_team.name}"
                ),
            })
            existing_pids.add(player.pid)

        self.current_team.transfer_rumors = existing[:limit]
        return self.current_team.transfer_rumors

    def get_media_stats(self) -> Dict:
        """Retorna os dados da cobertura e prepara o painel de rumores."""
        self.refresh_transfer_rumors()
        return self.current_team.get_media_stats()

    def promote_youth_player(self, team: Team, player_pid: str) -> Dict:
        """Promove um jogador da base e mantém pelo menos um jovem disponível."""
        player = next(
            (p for p in team.youth_players if p.pid == player_pid), None)
        if not player:
            return {"success": False, "reason": "Jogador da base não encontrado"}
        if not team.has_roster_capacity():
            return {
                "success": False,
                "reason": "Elenco principal cheio (máximo de 21 jogadores)"
            }

        team.youth_players.remove(player)
        player.is_starter = False
        team.players.append(player)

        # A base pode ter até sete jogadores. Se o último for promovido,
        # gere apenas uma reposição para manter a categoria ativa.
        if len(team.youth_players) < MIN_YOUTH_SQUAD_SIZE:
            occupied_pids = {
                current_player.pid
                for current_player in team.players + team.youth_players
            }
            replacement_index = MAX_YOUTH_SQUAD_SIZE
            while True:
                replacement = generate_youth_player(
                    team.name,
                    index=replacement_index,
                    rng=random.Random(
                        f"youth-replacement:{team.name}:{replacement_index}"
                    ),
                )
                if replacement.pid not in occupied_pids:
                    team.youth_players.append(replacement)
                    break
                replacement_index += 1

        self._sync_team_updates(team)
        return {"success": True, "player": player.name}

    def apply_halftime_substitutions(
            self, team: Team,
            substitutions: List[Tuple[str, str]]) -> Dict:
        """Aplica até três trocas entre titulares e reservas no intervalo."""
        if len(substitutions) > 3:
            return {
                "success": False,
                "reason": "O limite é de 3 substituições no intervalo."
            }

        outgoing_ids = [out_pid for out_pid, _ in substitutions]
        incoming_ids = [in_pid for _, in_pid in substitutions]
        if (len(set(outgoing_ids)) != len(outgoing_ids)
                or len(set(incoming_ids)) != len(incoming_ids)):
            return {
                "success": False,
                "reason": "Um jogador não pode participar de duas trocas."
            }

        players_by_pid = {player.pid: player for player in team.players}
        outgoing = [players_by_pid.get(pid) for pid in outgoing_ids]
        incoming = [players_by_pid.get(pid) for pid in incoming_ids]
        if any(player is None for player in outgoing + incoming):
            return {
                "success": False,
                "reason": "Uma das substituições não encontrou o jogador."
            }
        if any(not player.is_starter for player in outgoing):
            return {
                "success": False,
                "reason": "Só é possível retirar jogadores titulares."
            }
        if any(player.is_starter for player in incoming):
            return {
                "success": False,
                "reason": "Só é possível colocar jogadores reservas."
            }

        for player in outgoing:
            player.is_starter = False
            player.happiness = max(MIN_HAPPINESS, player.happiness - 1)
        for player in incoming:
            player.is_starter = True
            player.happiness = min(MAX_HAPPINESS, player.happiness + 1)
            player.coach_trust = min(10, player.coach_trust + 1)

        self._sync_team_updates(team)
        return {
            "success": True,
            "count": len(substitutions),
            "players": [player.name for player in incoming],
        }

    def transfer_player(self,
                        from_team: Team,
                        to_team: Team,
                        player: Player,
                        transfer_fee: Optional[int] = None) -> Dict:
        """Execute a player transfer using the player's authoritative fee.

        ``transfer_fee`` is retained as an optional compatibility argument for
        older callers, but it is never trusted. The fee must always be derived
        from the player here so lower-level callers cannot forge the amount
        charged or paid.
        """
        if from_team is to_team or from_team.name == to_team.name:
            return {
                "success": False,
                "reason": "O time vendedor e comprador não podem ser o mesmo"
            }

        owned_player = next(
            (roster_player for roster_player in from_team.players
             if roster_player.pid == player.pid),
            None,
        )
        if owned_player is None:
            return {
                "success": False,
                "reason": "Jogador não pertence ao time vendedor"
            }

        # Use the roster's canonical object so a caller cannot transfer a
        # forged object with the same PID but different player attributes.
        player = owned_player
        authoritative_fee = self.calculate_transfer_fee(player)

        if not self.is_transfer_window_open():
            return {
                "success": False,
                "reason": "Janela de transferências fechada"
            }

        if not to_team.has_roster_capacity():
            return {
                "success": False,
                "reason": "Elenco principal cheio (máximo de 21 jogadores)"
            }

        if not to_team.can_afford_player(player.salary, authoritative_fee):
            return {
                "success": False,
                "reason": "Time não pode pagar pelo jogador"
            }

        # Remove player from old team (por pid — nomes podem se repetir)
        from_team.players = [
            p for p in from_team.players if p.pid != player.pid
        ]
        player.is_starter = False  # Chega como reserva no novo time
        from_team.money += authoritative_fee

        # Add player to new team
        to_team.players.append(player)
        to_team.money -= authoritative_fee

        # Update team morale based on player strength
        if player.strength > 40:
            to_team.morale = min(100, to_team.morale + 10)
            from_team.morale = max(0, from_team.morale - 5)

        # Sincronizar atualizações com as divisões
        self._sync_team_updates(from_team)
        self._sync_team_updates(to_team)

        # Verificar conquista - primeira transferência
        unlocked_achievements = []
        if to_team.name == self.current_team.name and not self.manager.has_achievement(
                "first_transfer"):
            achievement = self._available_achievements["first_transfer"]
            if self.manager.unlock_achievement(achievement):
                unlocked_achievements.append(achievement)

        return {
            "success": True,
            "player": player.name,
            "transfer_fee": authoritative_fee,
            "unlocked_achievements":
            [a.to_dict() for a in unlocked_achievements]
        }

    def improve_stadium(self) -> Dict:
        """Melhora o estádio do time e retorna o resultado"""
        current_level = self.current_team.stadium_level
        cost = self.current_team.stadium_level * 1000000  # 1M por nível

        if self.current_team.money >= cost:
            self.current_team.money -= cost
            self.current_team.stadium_level += 1
            self.current_team.fan_satisfaction = min(
                100, self.current_team.fan_satisfaction + 5)

            # Sincronizar atualizações
            self._sync_team_updates(self.current_team)

            # Verificar conquista - melhoria do estádio
            unlocked_achievements = []
            if not self.manager.has_achievement("stadium_upgrade"):
                achievement = self._available_achievements["stadium_upgrade"]
                if self.manager.unlock_achievement(achievement):
                    unlocked_achievements.append(achievement)

            return {
                "success":
                True,
                "new_level":
                self.current_team.stadium_level,
                "cost":
                cost,
                "unlocked_achievements":
                [a.to_dict() for a in unlocked_achievements]
            }
        else:
            return {"success": False, "required": cost}

    def improve_training(self) -> Dict:
        """Melhora o centro de treinamento e retorna o resultado"""
        current_level = self.current_team.training_level
        cost = self.current_team.training_level * 500000  # 500k por nível

        if self.current_team.money >= cost:
            self.current_team.money -= cost
            self.current_team.training_level += 1

            # Sincronizar atualizações
            self._sync_team_updates(self.current_team)

            # Verificar conquista - melhoria do centro de treinamento
            unlocked_achievements = []
            if not self.manager.has_achievement("training_upgrade"):
                achievement = self._available_achievements["training_upgrade"]
                if self.manager.unlock_achievement(achievement):
                    unlocked_achievements.append(achievement)

            return {
                "success":
                True,
                "new_level":
                self.current_team.training_level,
                "cost":
                cost,
                "unlocked_achievements":
                [a.to_dict() for a in unlocked_achievements]
            }
        else:
            return {"success": False, "required": cost}

    def end_season(self) -> Dict:
        """Finaliza a temporada atual e retorna informações sobre o resultado"""
        # Sort teams by points (ordenar por pontos, depois saldo de gols)
        for division in self.division_teams.values():
            division.sort(key=lambda x: x.points, reverse=True)

        # Verificar se o time do usuário é campeão
        is_champion = False
        promotion = False
        relegation = False

        # Encontrar a posição do time do usuário na divisão
        current_div_teams = self.division_teams[self.current_team.division]
        try:
            position = current_div_teams.index(self.current_team) + 1
            is_champion = position == 1
            # Promoção: os 2 primeiros sobem (exceto na Série A)
            promotion = position <= 2 and self.current_team.division != 'A'
            # Rebaixamento: os 2 últimos caem (exceto na Série F)
            relegation = position >= len(
                current_div_teams) - 1 and self.current_team.division != 'F'
        except ValueError:
            position = 0

        # Handle promotions and relegations usando um snapshot das classificações
        # (evita que um time suba/caia mais de uma divisão na mesma passagem)
        self._apply_division_changes()

        # Atualizar estatísticas do manager
        self.manager.seasons += 1
        if promotion:
            self.manager.promotions += 1
        if relegation:
            self.manager.relegations += 1
        if is_champion:
            self.manager.trophies += 1

        # Incrementar temporadas jogadas
        self.seasons_played += 1

        # O passar da temporada afeta idade e desenvolvimento, inclusive da
        # base. Jogadores jovens aproveitam o trabalho do CT mesmo sem atuar.
        for division in self.division_teams.values():
            for team in division:
                for player in team.players + team.youth_players:
                    player.age = min(MAX_PLAYER_AGE, player.age + 1)
                    if player in team.youth_players and player.age <= 23:
                        player.strength = min(
                            99, player.strength + max(1, team.training_level // 2))

        # Verificar conquistas enquanto as estatísticas da temporada ainda
        # estão disponíveis (especialmente a conquista de invencibilidade).
        unlocked_achievements = self.check_achievements()

        # Reset points and stats for new season
        for division in self.division_teams.values():
            for team in division:
                team.points = 0
                team.matches_played = 0
                team.wins = 0
                team.draws = 0
                team.losses = 0

        # Resetar o progresso da temporada
        self.current_round = 0
        self.is_return_leg = False
        self.fixtures = []
        self.fixtures_by_division = {}
        self.season_results = []

        # Construir resposta
        return {
            "position": position,
            "is_champion": is_champion,
            "promotion": promotion,
            "relegation": relegation,
            "seasons_played": self.seasons_played,
            "current_division": self.current_team.division,
            "unlocked_achievements":
            [a.to_dict() for a in unlocked_achievements]
        }

    def _apply_division_changes(self):
        """Aplica promoções e rebaixamentos de todas as divisões de uma vez,
        a partir de um snapshot das classificações finais. Cada time se move
        no máximo uma divisão por temporada."""
        order = ['A', 'B', 'C', 'D', 'E', 'F']
        higher = {d: order[i - 1] for i, d in enumerate(order) if i > 0}
        lower = {d: order[i + 1] for i, d in enumerate(order) if i < 5}

        # Snapshot das classificações (já ordenadas por pontos em end_season)
        standings = {d: list(self.division_teams.get(d, [])) for d in order}

        moves = []  # (team, from_div, to_div)
        for div in order:
            teams = standings[div]
            if len(teams) < 4:
                continue  # Divisão pequena demais para promover E rebaixar
            if div in higher:
                for team in teams[:2]:
                    moves.append((team, div, higher[div]))
            if div in lower:
                for team in teams[-2:]:
                    moves.append((team, div, lower[div]))

        for team, from_div, to_div in moves:
            if team in self.division_teams[from_div]:
                self.division_teams[from_div].remove(team)
            team.division = to_div
            self.division_teams[to_div].append(team)

    def to_dict(self) -> Dict:
        """Convert game state to dictionary for storage"""
        # Converter o histórico de partidas para dicionários
        match_history_dict = []
        if hasattr(self, 'match_history'):
            for match in self.match_history:
                match_dict = {
                    'home_team': match.home_team,
                    'away_team': match.away_team,
                    'score': match.score,
                    'date': match.date.isoformat() if match.date else None,
                    'division': match.division,
                    'round': match.round,
                    'season': match.season,
                    'player_stats': match.player_stats,
                    'events': match.events
                }
                match_history_dict.append(match_dict)

        return {
            'current_team': self.current_team.to_dict(),
            'division_teams': {
                div: [t.to_dict() for t in teams]
                for div, teams in self.division_teams.items()
            },
            'extra_teams': [t.to_dict() for t in self.extra_teams],
            'manager': self.manager.to_dict(),
            'current_round': self.current_round,
            'season_results': self.season_results,
            'fixtures': [],
            'fixtures_by_division': {
                division: [[(t1.name, t2.name) for t1, t2 in round_matches]
                           for round_matches in rounds]
                for division, rounds in self.fixtures_by_division.items()
            },
            'current_team_id': getattr(self, 'current_team_id', None),
            'is_return_leg': self.is_return_leg,
            'seasons_played': self.seasons_played,
            'total_rounds': self.total_rounds,
            'first_window_start': self.first_window_start,
            'first_window_end': self.first_window_end,
            'second_window_start': self.second_window_start,
            'second_window_end': self.second_window_end,
            'match_history': match_history_dict
        }

    @classmethod
    def from_dict(cls, data: Dict) -> 'GameState':
        """Create game state from dictionary"""
        game_state = cls.__new__(cls)  # Create without calling __init__

        # Convert current team
        game_state.current_team = Team.from_dict(data['current_team'])
        game_state.current_team_id = data.get('current_team_id')

        # Convert division teams
        game_state.division_teams = {}
        for div, teams in data['division_teams'].items():
            loaded_teams = [Team.from_dict(t) for t in teams]
            canonical_teams = []
            for team in loaded_teams:
                if team.name == game_state.current_team.name:
                    canonical_teams.append(game_state.current_team)
                else:
                    canonical_teams.append(team)
            if (div == game_state.current_team.division
                    and all(t.name != game_state.current_team.name
                            for t in canonical_teams)):
                canonical_teams.append(game_state.current_team)
            game_state.division_teams[div] = canonical_teams

        # Convert extra teams
        game_state.extra_teams = [
            Team.from_dict(t) for t in data.get('extra_teams', [])
        ]

        # Match statistics are indexed by pid, so uniqueness must hold across
        # opposing teams too, not just within each team's roster.  Start with
        # the manager's team to preserve its IDs when repairing malformed
        # saves, then use the canonical division/extra-team order.
        ordered_teams = [game_state.current_team]
        ordered_team_ids = {id(game_state.current_team)}
        for division in game_state.division_teams.values():
            for team in division:
                if id(team) not in ordered_team_ids:
                    ordered_teams.append(team)
                    ordered_team_ids.add(id(team))
        for team in game_state.extra_teams:
            if id(team) not in ordered_team_ids:
                ordered_teams.append(team)
                ordered_team_ids.add(id(team))
        legacy_player_ids = {
            (team.name, index): player.pid
            for team in ordered_teams
            for index, player in enumerate(team.players)
        }
        normalize_game_roster_pids(ordered_teams)

        # Load manager data or create default
        if 'manager' in data:
            game_state.manager = Manager.from_dict(data['manager'])
        else:
            game_state.manager = Manager.create_default()

        # Reuse the canonical team objects in all fixture references.
        teams_by_name = {
            team.name: team
            for division in game_state.division_teams.values()
            for team in division
        }
        teams_by_name.update(
            {team.name: team for team in game_state.extra_teams})
        teams_by_name[game_state.current_team.name] = game_state.current_team

        def resolve_team(team_data):
            team_name = team_data if isinstance(team_data, str) else team_data.get(
                'name')
            if team_name in teams_by_name:
                return teams_by_name[team_name]
            team = Team.from_dict(team_data)
            teams_by_name[team.name] = team
            return team

        game_state.current_round = data.get('current_round', 0)
        game_state.season_results = data.get('season_results', [])
        game_state.fixtures = []
        serialized_division_fixtures = data.get('fixtures_by_division', {})

        def _is_round_based(fixtures) -> bool:
            """Novo formato: lista de rodadas (lista de listas de pares)."""
            if not fixtures:
                return True
            first = fixtures[0]
            return isinstance(first, list) and (not first or isinstance(
                first[0], (list, tuple)))

        legacy_format = any(
            not _is_round_based(fixtures)
            for fixtures in serialized_division_fixtures.values())
        if legacy_format or not serialized_division_fixtures:
            game_state.fixtures_by_division = {}
        else:
            game_state.fixtures_by_division = {
                division:
                [[(resolve_team(t1), resolve_team(t2))
                  for t1, t2 in round_matches] for round_matches in rounds]
                for division, rounds in serialized_division_fixtures.items()
            }
        game_state.is_return_leg = data.get('is_return_leg', False)
        game_state.seasons_played = data.get('seasons_played', 0)
        game_state.total_rounds = data.get('total_rounds', 14)
        game_state.first_window_start = data.get('first_window_start', 0)
        game_state.first_window_end = data.get('first_window_end', 3)
        game_state.second_window_start = data.get('second_window_start', 7)
        game_state.second_window_end = data.get('second_window_end', 10)

        # Inicializar histórico de partidas
        game_state.match_history = []
        if 'match_history' in data:
            from datetime import datetime
            migrated_history = migrate_match_history_player_stats(
                data['match_history'], ordered_teams, legacy_player_ids)
            for match_dict in migrated_history:
                date = datetime.now()
                if match_dict['date']:
                    try:
                        date = datetime.fromisoformat(match_dict['date'])
                    except (ValueError, TypeError):
                        date = datetime.now()

                match_record = MatchRecord(
                    home_team=match_dict['home_team'],
                    away_team=match_dict['away_team'],
                    score=tuple(match_dict['score']),
                    date=date,
                    division=match_dict['division'],
                    round=match_dict['round'],
                    season=match_dict['season'],
                    player_stats=match_dict['player_stats'],
                    events=match_dict['events'])
                game_state.match_history.append(match_record)

        # Inicializar conquistas
        game_state.initialize_achievements()

        # Se os fixtures estiverem ausentes ou em formato antigo, regenerar
        if not game_state.fixtures_by_division:
            game_state.generate_fixtures()

        return game_state
