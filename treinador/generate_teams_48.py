import json
import random

# Elencos reais publicados para a temporada 2026. O gerador mantém os
# atributos do simulador, mas usa estes nomes para novas partidas/saves.
with open("data/rosters_2026.json", "r", encoding="utf-8") as f:
    rosters_2026 = json.load(f)

# Times organizados por relevância no cenário brasileiro
# Série A: 8 times mais relevantes/tradicionais
serie_a_times = [
    ("palmeiras", "Palmeiras", "SP"),
    ("flamengo", "Flamengo", "RJ"),
    ("sao_paulo", "São Paulo", "SP"),
    ("corinthians", "Corinthians", "SP"),
    ("internacional", "Internacional", "RS"),
    ("atletico_mg", "Atlético-MG", "MG"),
    ("cruzeiro", "Cruzeiro", "MG"),
    ("fluminense", "Fluminense", "RJ")
]

# Série B: 8 times de grande relevância regional
serie_b_times = [
    ("gremio", "Grêmio", "RS"),
    ("santos", "Santos", "SP"),
    ("vasco", "Vasco da Gama", "RJ"),
    ("botafogo", "Botafogo", "RJ"),
    ("bahia", "Bahia", "BA"),
    ("fortaleza", "Fortaleza", "CE"),
    ("athletico_pr", "Athletico-PR", "PR"),
    ("atletico_go", "Atlético-GO", "GO")
]

# Série C: 8 times relevantes regionalmente
serie_c_times = [
    ("vitoria", "Vitória", "BA"),
    ("ceara", "Ceará", "CE"),
    ("sport", "Sport Recife", "PE"),
    ("coritiba", "Coritiba", "PR"),
    ("goias", "Goiás", "GO"),
    ("america_mg", "América-MG", "MG"),
    ("bragantino", "Red Bull Bragantino", "SP"),
    ("cuiaba", "Cuiabá", "MT")
]

# Série D: 8 times tradicionais em reconstrução
serie_d_times = [
    ("nautico", "Náutico", "PE"),
    ("santa_cruz", "Santa Cruz", "PE"),
    ("ponte_preta", "Ponte Preta", "SP"),
    ("guarani", "Guarani", "SP"),
    ("chapecoense", "Chapecoense", "SC"),
    ("avai", "Avaí", "SC"),
    ("criciuma", "Criciúma", "SC"),
    ("portuguesa", "Portuguesa", "SP")
]

# Série E: 8 times emergentes
serie_e_times = [
    ("juventude", "Juventude", "RS"),
    ("mirassol", "Mirassol FC", "SP"),
    ("novorizontino", "Novorizontino", "SP"),
    ("operario_pr", "Operário-PR", "PR"),
    ("botafogo_sp", "Botafogo-SP", "SP"),
    ("amazonas", "Amazonas", "AM"),
    ("vila_nova", "Vila Nova", "GO"),
    ("abc", "ABC", "RN")
]

# Série F: 8 times em desenvolvimento
serie_f_times = [
    ("remo", "Remo", "PA"),
    ("paysandu", "Paysandu", "PA"),
    ("csa", "CSA", "AL"),
    ("crb", "CRB", "AL"),
    ("figueirense", "Figueirense", "SC"),
    ("londrina", "Londrina", "PR"),
    ("tombense", "Tombense", "MG"),
    ("ferroviaria", "Ferroviária", "SP")
]

# Nomes de jogadores brasileiros comuns
nomes = ["João", "Pedro", "Lucas", "Gabriel", "Rafael", "Felipe", "Bruno", "Matheus", "Carlos", "Diego", 
         "Anderson", "Fernando", "Ricardo", "Roberto", "Paulo", "André", "Marcelo", "Vinícius", "Thiago", "Daniel"]
sobrenomes = ["Silva", "Santos", "Oliveira", "Souza", "Lima", "Costa", "Pereira", "Alves", "Ferreira", "Rodrigues",
              "Ribeiro", "Martins", "Carvalho", "Araújo", "Gomes", "Rocha", "Mendes", "Barbosa", "Cardoso", "Dias"]

posicoes = {
    "GK": ("Goleiro", 1),
    "DF": ("Zagueiro", 4),
    "LB": ("Lateral Esquerdo", 1),
    "RB": ("Lateral Direito", 1),
    "MF": ("Meio-campo", 4),
    "FW": ("Atacante", 3)
}

def gerar_jogador(pos_code, base_strength, nome=None):
    nome = nome or f"{random.choice(nomes)} {random.choice(sobrenomes)}"
    pos_nome, _ = posicoes[pos_code]
    strength = base_strength + random.randint(-5, 5)
    salary = strength * 500 + random.randint(1000, 5000)
    
    personalidades = ["Líder", "Trabalhador", "Criativo", "Polêmico", "Pacificador"]
    
    return {
        "name": nome,
        "position": pos_code,
        "strength": max(30, min(99, strength)),
        "salary": salary,
        "personality": random.choice(personalidades),
        "age": random.randint(18, 34),
        "happiness": random.randint(2, 5),
        "is_special": random.random() < 0.1  # 10% de chance de ser especial
    }

def gerar_elenco(divisao, team_id):
    # Forças base por divisão (otimizadas para 8 times)
    forças = {"A": 78, "B": 68, "C": 58, "D": 50, "E": 43, "F": 38}
    base_strength = forças[divisao]
    
    roster_names = rosters_2026.get(team_id, [])
    position_sequence = [
        "GK", "DF", "DF", "DF", "DF", "LB", "RB",
        "MF", "MF", "MF", "MF", "FW", "FW", "FW",
    ]
    if len(roster_names) == len(position_sequence):
        return [
            gerar_jogador(pos_code, base_strength, nome)
            for nome, pos_code in zip(roster_names, position_sequence)
        ]

    elenco = []
    for pos_code, (pos_nome, qtd) in posicoes.items():
        for _ in range(qtd):
            elenco.append(gerar_jogador(pos_code, base_strength))
    
    return elenco

def gerar_time(team_id, team_name, state, divisao, dinheiro_base):
    estilos = ["Ofensivo", "Defensivo", "Equilibrado", "Posse de Bola", "Contra-Ataque"]
    experiencia = random.randint(1, 20)
    salario_coach = 5000 + (experiencia * 500)
    
    return {
        "id": team_id,
        "name": team_name,
        "division": divisao,
        "initial_money": dinheiro_base + random.randint(-500000, 500000),
        "coach": {
            "name": f"{random.choice(nomes)} {random.choice(sobrenomes)}",
            "experience": experiencia,
            "style": random.choice(estilos),
            "salary": salario_coach
        },
        "players": gerar_elenco(divisao, team_id),
        "stadium_level": 1,
        "training_level": 1
    }

# Gerar todos os times
times = []

# Série A - Times mais relevantes
for team_id, team_name, state in serie_a_times:
    times.append(gerar_time(team_id, team_name, state, "A", 50000000))

# Série B - Times de grande porte
for team_id, team_name, state in serie_b_times:
    times.append(gerar_time(team_id, team_name, state, "B", 25000000))

# Série C - Times relevantes regionalmente
for team_id, team_name, state in serie_c_times:
    times.append(gerar_time(team_id, team_name, state, "C", 12000000))

# Série D - Times tradicionais
for team_id, team_name, state in serie_d_times:
    times.append(gerar_time(team_id, team_name, state, "D", 6000000))

# Série E - Times emergentes
for team_id, team_name, state in serie_e_times:
    times.append(gerar_time(team_id, team_name, state, "E", 3000000))

# Série F - Times em desenvolvimento
for team_id, team_name, state in serie_f_times:
    times.append(gerar_time(team_id, team_name, state, "F", 1500000))

# Criar estrutura final
data = {"teams": times}

# Salvar em arquivo
with open("data/initial_data.json", "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print(f"✓ Arquivo criado com {len(times)} times organizados por relevância!")
print(f"  - Série A: {len(serie_a_times)} times (Elite)")
print(f"  - Série B: {len(serie_b_times)} times (Grande porte)")
print(f"  - Série C: {len(serie_c_times)} times (Relevância regional)")
print(f"  - Série D: {len(serie_d_times)} times (Tradicionais)")
print(f"  - Série E: {len(serie_e_times)} times (Emergentes)")
print(f"  - Série F: {len(serie_f_times)} times (Desenvolvimento)")
print(f"\nTotal: {len(times)} clubes no sistema")
