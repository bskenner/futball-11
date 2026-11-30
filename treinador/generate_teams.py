import json
import random

# Times reais do Brasileirão 2025
serie_a_times = [
    ("palmeiras", "Palmeiras", "SP"),
    ("flamengo", "Flamengo", "RJ"),
    ("botafogo", "Botafogo", "RJ"),
    ("sao_paulo", "São Paulo", "SP"),
    ("santos", "Santos", "SP"),
    ("corinthians", "Corinthians", "SP"),
    ("internacional", "Internacional", "RS"),
    ("gremio", "Grêmio", "RS"),
    ("atletico_mg", "Atlético-MG", "MG"),
    ("cruzeiro", "Cruzeiro", "MG"),
    ("fluminense", "Fluminense", "RJ"),
    ("vasco", "Vasco da Gama", "RJ"),
    ("bahia", "Bahia", "BA"),
    ("vitoria", "Vitória", "BA"),
    ("fortaleza", "Fortaleza", "CE"),
    ("ceara", "Ceará", "CE"),
    ("bragantino", "Red Bull Bragantino", "SP"),
    ("juventude", "Juventude", "RS"),
    ("sport", "Sport Recife", "PE"),
    ("mirassol", "Mirassol FC", "SP")
]

serie_b_times = [
    ("athletico_pr", "Athletico-PR", "PR"),
    ("atletico_go", "Atlético-GO", "GO"),
    ("criciuma", "Criciúma", "SC"),
    ("cuiaba", "Cuiabá", "MT"),
    ("coritiba", "Coritiba", "PR"),
    ("goias", "Goiás", "GO"),
    ("america_mg", "América-MG", "MG"),
    ("chapecoense", "Chapecoense", "SC"),
    ("avai", "Avaí", "SC"),
    ("operario_pr", "Operário-PR", "PR"),
    ("novorizontino", "Novorizontino", "SP"),
    ("botafogo_sp", "Botafogo-SP", "SP"),
    ("ferroviaria", "Ferroviária", "SP"),
    ("amazonas", "Amazonas", "AM"),
    ("paysandu", "Paysandu", "PA"),
    ("remo", "Remo", "PA"),
    ("crb", "CRB", "AL"),
    ("vila_nova", "Vila Nova", "GO"),
    ("volta_redonda", "Volta Redonda", "RJ"),
    ("athletic", "Athletic Club", "MG")
]

serie_c_times = [
    ("nautico", "Náutico", "PE"),
    ("figueirense", "Figueirense", "SC"),
    ("ponte_preta", "Ponte Preta", "SP"),
    ("guarani", "Guarani", "SP"),
    ("ituano", "Ituano", "SP"),
    ("brusque", "Brusque", "SC"),
    ("abc", "ABC", "RN"),
    ("botafogo_pb", "Botafogo-PB", "PB"),
    ("csa", "CSA", "AL"),
    ("tombense", "Tombense", "MG"),
    ("londrina", "Londrina", "PR"),
    ("caxias", "Caxias", "RS"),
    ("ypiranga", "Ypiranga", "RS"),
    ("floresta", "Floresta", "CE"),
    ("confianca", "Confiança", "SE"),
    ("sao_bernardo", "São Bernardo", "SP"),
    ("retro", "Retrô", "PE"),
    ("itabaiana", "Itabaiana", "SE"),
    ("anapolis", "Anápolis", "GO"),
    ("maringa", "Maringá", "PR")
]

serie_d_times = [
    ("santa_cruz", "Santa Cruz", "PE"),
    ("portuguesa", "Portuguesa", "SP"),
    ("inter_limeira", "Inter de Limeira", "SP"),
    ("sao_bento", "São Bento", "SP"),
    ("agua_santa", "Água Santa", "SP"),
    ("ferroviario", "Ferroviário", "CE"),
    ("cascavel", "Cascavel CR", "PR"),
    ("cianorte", "Cianorte", "PR"),
    ("joinville", "Joinville", "SC"),
    ("marcilio_dias", "Marcílio Dias", "SC"),
    ("monsoon", "Monsoon", "RS"),
    ("brasil_pelotas", "Brasil de Pelotas", "RS"),
    ("avenida", "Avenida", "RS"),
    ("manaus", "Manaus FC", "AM"),
    ("porto_velho", "Porto Velho", "RO"),
    ("trem", "Trem", "AP"),
    ("rio_branco_ac", "Rio Branco", "AC"),
    ("asa", "ASA", "AL"),
    ("jacuipense", "Jacuipense", "BA"),
    ("atletico_ce", "Atlético-CE", "CE")
]

serie_e_times = [
    ("iguatu", "Iguatu", "CE"),
    ("moto_club", "Moto Club", "MA"),
    ("sampaio_correa", "Sampaio Corrêa", "MA"),
    ("treze", "Treze", "PB"),
    ("sousa", "Sousa", "PB"),
    ("petrolina", "Petrolina", "PE"),
    ("central", "Central", "PE"),
    ("altos", "Altos", "PI"),
    ("parnahyba", "Parnahyba", "PI"),
    ("america_rn", "América-RN", "RN"),
    ("lagarto", "Lagarto", "SE"),
    ("real_brasilia", "Real Brasília", "DF"),
    ("ceilandia", "Ceilândia", "DF"),
    ("goiatuba", "Goiatuba", "GO"),
    ("aparecidense", "Aparecidense", "GO"),
    ("uniao_rondonopolis", "União Rondonópolis", "MT"),
    ("luverdense", "Luverdense", "MT"),
    ("operario_ms", "Operário-MS", "MS"),
    ("real_noroeste", "Real Noroeste", "ES"),
    ("rio_branco_es", "Rio Branco-ES", "ES")
]

serie_f_times = [
    ("democrata_gv", "Democrata-GV", "MG"),
    ("pouso_alegre", "Pouso Alegre", "MG"),
    ("patrocinense", "Patrocinense", "MG"),
    ("portuguesa_rj", "Portuguesa-RJ", "RJ"),
    ("nova_iguacu", "Nova Iguaçu", "RJ"),
    ("marica", "Maricá", "RJ"),
    ("barra", "Barra", "SC"),
    ("iranduba", "Iranduba", "AM"),
    ("carajas", "Carajás", "PA"),
    ("aguia_marabá", "Águia de Marabá", "PA"),
    ("gas", "GAS", "RR"),
    ("uniao_to", "União-TO", "TO"),
    ("tocantinopolis", "Tocantinópolis", "TO"),
    ("cse", "CSE", "AL"),
    ("atletico_alagoinhas", "Atlético Alagoinhas", "BA"),
    ("juazeirense", "Juazeirense", "BA"),
    ("maracanã", "Maracanã", "CE"),
    ("maranhao", "Maranhão AC", "MA"),
    ("potiguar", "Potiguar de Mossoró", "RN"),
    ("humaita", "Humaitá", "AC")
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

def gerar_jogador(pos_code, base_strength):
    nome = f"{random.choice(nomes)} {random.choice(sobrenomes)}"
    pos_nome, _ = posicoes[pos_code]
    strength = base_strength + random.randint(-5, 5)
    salary = strength * 500 + random.randint(1000, 5000)
    
    return {
        "name": nome,
        "position": pos_code,
        "strength": max(30, min(99, strength)),
        "salary": salary
    }

def gerar_elenco(divisao):
    # Forças base por divisão
    forças = {"A": 75, "B": 65, "C": 55, "D": 50, "E": 45, "F": 40}
    base_strength = forças[divisao]
    
    elenco = []
    for pos_code, (pos_nome, qtd) in posicoes.items():
        for _ in range(qtd):
            elenco.append(gerar_jogador(pos_code, base_strength))
    
    return elenco

def gerar_time(team_id, team_name, state, divisao, dinheiro_base):
    return {
        "id": team_id,
        "name": team_name,
        "division": divisao,
        "initial_money": dinheiro_base + random.randint(-500000, 500000),
        "coach": {
            "name": f"{random.choice(nomes)} {random.choice(sobrenomes)}",
            "experience": random.randint(1, 20)
        },
        "players": gerar_elenco(divisao),
        "stadium_level": 1,
        "training_level": 1
    }

# Gerar todos os times
times = []

# Série A
for team_id, team_name, state in serie_a_times:
    times.append(gerar_time(team_id, team_name, state, "A", 50000000))

# Série B
for team_id, team_name, state in serie_b_times:
    times.append(gerar_time(team_id, team_name, state, "B", 20000000))

# Série C
for team_id, team_name, state in serie_c_times:
    times.append(gerar_time(team_id, team_name, state, "C", 10000000))

# Série D
for team_id, team_name, state in serie_d_times:
    times.append(gerar_time(team_id, team_name, state, "D", 5000000))

# Série E
for team_id, team_name, state in serie_e_times:
    times.append(gerar_time(team_id, team_name, state, "E", 3000000))

# Série F
for team_id, team_name, state in serie_f_times:
    times.append(gerar_time(team_id, team_name, state, "F", 2000000))

# Criar estrutura final
data = {"teams": times}

# Salvar em arquivo
with open("data/initial_data.json", "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print(f"✓ Arquivo criado com {len(times)} times!")
print(f"  - Série A: {len(serie_a_times)} times")
print(f"  - Série B: {len(serie_b_times)} times")
print(f"  - Série C: {len(serie_c_times)} times")
print(f"  - Série D: {len(serie_d_times)} times")
print(f"  - Série E: {len(serie_e_times)} times")
print(f"  - Série F: {len(serie_f_times)} times")
