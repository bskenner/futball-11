"""Smoke tests for the player-facing game flows.

These tests use Flask's test client and keep all game data in the session.
They intentionally do not use the SQLAlchemy models or write to the database.
"""

import copy
import json
import os
import random
import tempfile
import unittest
from unittest.mock import patch

# The application creates its database tables while importing. Use an
# in-memory database so running this suite cannot touch a configured database.
os.environ["DATABASE_URL"] = "sqlite:///:memory:"

from app import app, initial_data  # noqa: E402
from game_logic import (GameState, MAX_MAIN_SQUAD_SIZE, Player,
                        generate_youth_player)  # noqa: E402


# Keep Flask-Session's filesystem cache outside the repository while tests
# run. This prevents test sessions from changing the application's local
# session files or appearing in git status.
app.session_interface.cache._path = tempfile.mkdtemp(prefix="befoot-tests-")

SERIE_F_TEAM_ID = next(
    team["id"] for team in initial_data["teams"] if team["division"] == "F"
)


class GameFlowTestCase(unittest.TestCase):
    def setUp(self):
        random.seed(7)
        app.config.update(TESTING=True, WTF_CSRF_ENABLED=False)
        self.client = app.test_client()

    def start_game(self):
        response = self.client.post(
            "/start_game",
            data={"team": SERIE_F_TEAM_ID},
            follow_redirects=True,
        )
        self.assertEqual(response.status_code, 200)
        state = self.session_state()
        self.assertEqual(state.current_team.division, "F")
        return state

    def session_state(self):
        with self.client.session_transaction() as flask_session:
            serialized = copy.deepcopy(flask_session["game_state"])
        return GameState.from_dict(serialized)

    def store_state(self, state):
        with self.client.session_transaction() as flask_session:
            flask_session["game_state"] = state.to_dict()

    def test_main_navigation_pages_render_after_starting_game(self):
        """All pages linked from the game dashboard should render successfully."""
        self.assertEqual(self.client.get("/").status_code, 200)
        self.start_game()

        navigation_pages = [
            "/game",
            "/transfers",
            "/media",
            "/profile",
            "/achievements",
            "/match_history",
            "/player_stats",
            "/divisions",
        ]
        for path in navigation_pages:
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)

    def test_transfer_page_shows_full_squad_message_without_purchase_forms(self):
        state = self.start_game()
        while len(state.current_team.players) < MAX_MAIN_SQUAD_SIZE:
            replacement = copy.deepcopy(state.current_team.players[0])
            replacement.pid = f"full-squad-{len(state.current_team.players)}"
            state.current_team.players.append(replacement)
        self.store_state(state)

        response = self.client.get("/transfers")

        self.assertEqual(response.status_code, 200)
        page = response.get_data(as_text=True)
        self.assertIn("Elenco principal cheio (21 jogadores)", page)
        self.assertNotIn('<form action="/make_transfer"', page)

    def test_transfer_page_shows_purchase_forms_when_squad_has_room(self):
        state = self.start_game()
        state.current_team.money = 10**9
        self.store_state(state)

        response = self.client.get("/transfers")

        self.assertEqual(response.status_code, 200)
        page = response.get_data(as_text=True)
        self.assertNotIn("Elenco principal cheio (21 jogadores)", page)
        self.assertIn('<form action="/make_transfer" method="POST">', page)
        self.assertIn('name="action" value="review"', page)

    def test_unaffordable_transfer_shows_full_cost_and_shortfall(self):
        state = self.start_game()
        player, _, transfer_fee = next(iter(state.get_available_players()))
        first_year_salary = state.current_team.calculate_first_year_salary(
            player.salary)
        total_signing_cost = state.current_team.calculate_player_signing_cost(
            player.salary, transfer_fee)
        state.current_team.money = total_signing_cost - 1
        self.store_state(state)

        response = self.client.get("/transfers")

        self.assertEqual(response.status_code, 200)
        page = response.get_data(as_text=True)
        self.assertIn("Salário do 1º ano", page)
        self.assertIn("Valor da transferência", page)
        self.assertIn("Custo total", page)
        self.assertIn(f'R$ {first_year_salary:,.2f}', page)
        self.assertIn(f'R$ {transfer_fee:,.2f}', page)
        self.assertIn(f'R$ {total_signing_cost:,.2f}', page)
        self.assertIn("Faltam R$ 1.00", page)
        self.assertIn("Dinheiro insuficiente", page)

    def test_transfer_review_requires_confirmation_before_charging(self):
        state = self.start_game()
        state.current_team.money = 10**9
        player, from_team, displayed_fee = next(
            iter(state.get_available_players())
        )
        current_team_money = state.current_team.money
        from_team_money = from_team.money
        current_team_pids = [roster_player.pid
                             for roster_player in state.current_team.players]
        from_team_pids = [roster_player.pid
                          for roster_player in from_team.players]
        self.store_state(state)

        review_response = self.client.post(
            "/make_transfer",
            data={
                "action": "review",
                "player_pid": player.pid,
                "from_team": from_team.name,
                "transfer_fee": "1",
            },
        )

        self.assertEqual(review_response.status_code, 200)
        review_page = review_response.get_data(as_text=True)
        self.assertIn("Confirmar contratação", review_page)
        self.assertIn(player.name, review_page)
        self.assertIn(f'R$ {displayed_fee:,.2f}', review_page)
        reviewed_state = self.session_state()
        self.assertEqual(reviewed_state.current_team.money, current_team_money)
        self.assertEqual(
            reviewed_state.current_team.players[0].pid,
            current_team_pids[0],
        )
        reviewed_from_team = next(
            team
            for teams in reviewed_state.division_teams.values()
            for team in teams
            if team.name == from_team.name
        )
        self.assertEqual(reviewed_from_team.money, from_team_money)
        self.assertEqual(
            [roster_player.pid for roster_player in reviewed_state.current_team.players],
            current_team_pids,
        )
        self.assertEqual(
            [roster_player.pid for roster_player in reviewed_from_team.players],
            from_team_pids,
        )

        confirm_response = self.client.post(
            "/make_transfer",
            data={
                "action": "confirm",
                "player_pid": player.pid,
                "from_team": from_team.name,
            },
        )

        self.assertEqual(confirm_response.status_code, 302)
        completed_state = self.session_state()
        completed_from_team = next(
            team
            for teams in completed_state.division_teams.values()
            for team in teams
            if team.name == from_team.name
        )
        self.assertEqual(
            completed_state.current_team.money,
            current_team_money - displayed_fee,
        )
        self.assertEqual(
            completed_from_team.money,
            from_team_money + displayed_fee,
        )
        self.assertIn(
            player.pid,
            {roster_player.pid for roster_player in completed_state.current_team.players},
        )

    def test_initial_rosters_use_real_2026_player_names(self):
        self.assertEqual(initial_data.get("season"), 2026)
        self.assertEqual(len(initial_data["teams"]), 48)
        with open("data/rosters_2026.json", encoding="utf-8") as roster_file:
            rosters_2026 = json.load(roster_file)
        for team in initial_data["teams"]:
            with self.subTest(team=team["name"]):
                self.assertEqual(len(team["players"]), 14)
                self.assertEqual(
                    [player["name"] for player in team["players"]],
                    rosters_2026[team["id"]],
                )
                self.assertEqual(
                    len({player["name"] for player in team["players"]}),
                    14,
                )
                self.assertTrue(
                    all(15 <= player["age"] <= 45
                        for player in team["players"]))
                self.assertTrue(
                    all(1 <= player["happiness"] <= 5
                        for player in team["players"]))

    def test_player_attributes_round_trip_and_legacy_migration(self):
        player = Player(
            name="Teste",
            strength=30,
            personality="Calmo",
            is_special=False,
            salary=1000,
            age=40,
            happiness=5,
        )
        restored = Player.from_dict(player.to_dict())
        self.assertEqual(restored.age, 40)
        self.assertEqual(restored.happiness, 5)

        legacy = player.to_dict()
        legacy.pop("age")
        legacy.pop("happiness")
        migrated = Player.from_dict(legacy)
        self.assertEqual(migrated.age, 24)
        self.assertEqual(migrated.happiness, 3)

        clamped = Player.from_dict({**legacy, "age": 99, "happiness": -4})
        self.assertEqual(clamped.age, 45)
        self.assertEqual(clamped.happiness, 1)

    def test_youth_players_receive_valid_age_and_happiness(self):
        youth = generate_youth_player(
            "Time de Teste", index=0, rng=random.Random("test-youth"))
        self.assertTrue(15 <= youth.age <= 45)
        self.assertIn(youth.happiness, range(1, 6))

    def test_player_attributes_are_visible_on_game_pages(self):
        self.start_game()
        for path in ("/game", "/transfers", "/player_stats"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertIn("Idade", response.get_data(as_text=True))
                self.assertIn("Felicidade", response.get_data(as_text=True))
                self.assertIn("Confiança", response.get_data(as_text=True))

    def test_media_panel_shows_fans_trends_and_real_transfer_rumors(self):
        state = self.start_game()

        response = self.client.get("/media")

        self.assertEqual(response.status_code, 200)
        page = response.get_data(as_text=True)
        self.assertIn("Satisfação da torcida", page)
        self.assertIn("Mídia tradicional", page)
        self.assertIn("Redes sociais", page)
        self.assertIn("Especulações de transferências", page)

        updated = self.session_state()
        rumors = updated.current_team.transfer_rumors
        self.assertGreater(len(rumors), 0)
        available_pids = {
            player.pid for player, _, _ in updated.get_available_players()
        }
        self.assertTrue(
            all(rumor["player_pid"] in available_pids for rumor in rumors))
        self.assertTrue(
            all(rumor["possible_destinations"] for rumor in rumors))
        self.assertTrue(
            all(25 <= rumor["confidence"] <= 85 for rumor in rumors))

    def test_media_rumors_round_trip_and_legacy_save_migration(self):
        state = self.start_game()
        state.refresh_transfer_rumors()
        serialized = state.to_dict()
        restored = GameState.from_dict(serialized)

        self.assertEqual(restored.current_team.transfer_rumors,
                         state.current_team.transfer_rumors)

        legacy = copy.deepcopy(serialized)
        for team_data in legacy["division_teams"].values():
            for team_data_item in team_data:
                team_data_item.pop("transfer_rumors", None)
        legacy["current_team"].pop("transfer_rumors", None)
        migrated = GameState.from_dict(legacy)
        self.assertEqual(migrated.current_team.transfer_rumors, [])

    def test_match_updates_fan_satisfaction_and_media_sources(self):
        state = GameState(SERIE_F_TEAM_ID, initial_data)
        team = state.current_team
        opponent = next(
            other for other in state.division_teams[team.division]
            if other.name != team.name
        )
        team.fan_satisfaction = 50
        team.morale = 50
        for player in team.players:
            player.happiness = 3

        state._update_match_stats(team, opponent, [3, 0])
        self.assertGreater(team.fan_satisfaction, 50)

        result = {
            "home_team": team.name,
            "away_team": opponent.name,
            "score": [3, 0],
        }
        team.generate_media_news(result)
        self.assertEqual(
            {news.source for news in team.recent_news[-3:]},
            {"tv", "radio", "social"},
        )
        stats = team.get_media_stats()
        self.assertIn("Resultados em alta",
                      {trend["label"] for trend in stats["trends"]})

    def test_match_result_updates_happiness_and_coach_trust(self):
        state = GameState(SERIE_F_TEAM_ID, initial_data)
        current = state.current_team
        opponent = next(
            team for teams in state.division_teams.values()
            for team in teams if team.name != current.name
        )
        starter = next(player for player in current.players
                       if player.is_starter)
        starter.personality = "Cordeiro"
        starter.happiness = 3
        starter.coach_trust = 5

        state._update_match_stats(current, opponent, [2, 0])

        self.assertEqual(starter.happiness, 4)
        self.assertGreaterEqual(starter.coach_trust, 6)
        self.assertTrue(1 <= starter.happiness <= 5)

    def test_young_players_develop_with_match_experience_and_training(self):
        state = GameState(SERIE_F_TEAM_ID, initial_data)
        team = state.current_team
        player = next(player for player in team.players if player.is_starter)
        player.age = 20
        player.matches_played = 4
        team.training_level = 2
        before = player.strength

        changes = state._develop_team_after_match(team)

        self.assertEqual(player.strength, before + 1)
        self.assertEqual(changes[0]["pid"], player.pid)

    def test_key_post_actions_update_state_or_validate_input(self):
        """Exercise each form action without relying on a browser."""
        state = self.start_game()

        response = self.client.post(
            "/save_profile",
            data={
                "manager_name": "Teste",
                "avatar_style": "manager2",
                "avatar_color": "blue",
            },
            follow_redirects=True,
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.session_state().manager.name, "Teste")

        response = self.client.post(
            "/update_lineup",
            data={"formation": "4-3-3"},
            follow_redirects=True,
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.session_state().current_team.formation, "4-3-3")

        # Give the club enough money for both management actions; this only
        # changes the isolated session copy created by this test.
        state = self.session_state()
        state.current_team.money = 10**9
        self.store_state(state)
        response = self.client.post(
            "/manage_team",
            data={"action": "improve_stadium"},
            follow_redirects=True,
        )
        self.assertEqual(response.status_code, 200)
        response = self.client.post(
            "/manage_team",
            data={"action": "improve_training"},
            follow_redirects=True,
        )
        self.assertEqual(response.status_code, 200)
        state = self.session_state()
        self.assertEqual(state.current_team.stadium_level, 2)
        self.assertEqual(state.current_team.training_level, 2)

        youth_pid = state.current_team.youth_players[0].pid
        response = self.client.post(
            "/promote_youth",
            data={"player_pid": youth_pid},
            follow_redirects=True,
        )
        self.assertEqual(response.status_code, 200)
        state = self.session_state()
        self.assertGreaterEqual(len(state.current_team.youth_players), 1)
        self.assertLessEqual(len(state.current_team.youth_players), 7)
        self.assertEqual(len(state.current_team.players), 15)

        # A malformed player id must not change the club roster.
        player_count = len(state.current_team.players)
        response = self.client.post(
            "/make_transfer",
            data={"player_pid": "does-not-exist", "from_team": "Unknown FC"},
        )
        self.assertEqual(response.status_code, 302)
        self.assertEqual(len(self.session_state().current_team.players), player_count)

        response = self.client.post(
            "/simulate_match",
            data={"tactic": "Ofensivo"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Partida ao Vivo", response.data)
        response = self.client.post(
            "/finish_match",
            data={"decision": "continue"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Partida ao Vivo", response.data)
        response = self.client.post("/complete_match")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Resultado da Partida", response.data)

    def test_transfer_is_rejected_when_window_is_closed(self):
        state = self.start_game()
        state.current_round = 4
        state.current_team.money = 10**9
        from_team = next(
            team
            for teams in state.division_teams.values()
            for team in teams
            if team.name != state.current_team.name
        )
        player = from_team.players[0]
        self.store_state(state)

        response = self.client.post(
            "/make_transfer",
            data={
                "player_pid": player.pid,
                "from_team": from_team.name,
                # The route must calculate the fee itself.
                "transfer_fee": "1",
            },
        )
        self.assertEqual(response.status_code, 302)
        updated = self.session_state()
        self.assertNotIn(player.pid, {p.pid for p in updated.current_team.players})
        self.assertIn(
            player.pid,
            {
                p.pid
                for teams in updated.division_teams.values()
                for team in teams
                if team.name == from_team.name
                for p in team.players
            },
        )

    def test_displayed_transfer_fee_matches_amount_deducted(self):
        state = self.start_game()
        state.current_team.money = 10**9
        from_team = next(
            team
            for teams in state.division_teams.values()
            for team in teams
            if team.name != state.current_team.name
        )
        player = from_team.players[0]
        displayed_fee = next(
            fee
            for listed_player, listed_team, fee in state.get_available_players()
            if listed_player.pid == player.pid and listed_team.name == from_team.name
        )

        from_team_money = from_team.money
        current_team_money = state.current_team.money
        from_team_player_count = len(from_team.players)
        current_team_player_count = len(state.current_team.players)
        self.store_state(state)

        response = self.client.post(
            "/make_transfer",
            data={
                "player_pid": player.pid,
                "from_team": from_team.name,
                # A forged low price must not affect the completed transfer.
                "transfer_fee": "1",
            },
        )
        self.assertEqual(response.status_code, 302)

        updated = self.session_state()
        updated_from_team = next(
            team
            for teams in updated.division_teams.values()
            for team in teams
            if team.name == from_team.name
        )
        self.assertEqual(
            updated.current_team.money,
            current_team_money - displayed_fee,
        )
        self.assertEqual(updated_from_team.money, from_team_money + displayed_fee)
        self.assertEqual(
            len(updated.current_team.players),
            current_team_player_count + 1,
        )
        self.assertEqual(
            len(updated_from_team.players),
            from_team_player_count - 1,
        )
        self.assertIn(
            player.pid,
            {transferred.pid for transferred in updated.current_team.players},
        )
        self.assertNotIn(
            player.pid,
            {remaining.pid for remaining in updated_from_team.players},
        )

    def test_lower_level_transfer_ignores_forged_fee(self):
        state = self.start_game()
        state.current_team.money = 10**9
        player, from_team, displayed_fee = next(
            iter(state.get_available_players())
        )
        from_team_money = from_team.money
        current_team_money = state.current_team.money

        result = state.transfer_player(
            from_team,
            state.current_team,
            player,
            transfer_fee=1,
        )

        self.assertTrue(result["success"])
        self.assertEqual(result["transfer_fee"], displayed_fee)
        self.assertEqual(
            state.current_team.money,
            current_team_money - displayed_fee,
        )
        self.assertEqual(from_team.money, from_team_money + displayed_fee)

    def test_lower_level_transfer_rejects_player_not_owned_by_seller(self):
        state = self.start_game()
        state.current_team.money = 10**9
        from_team = next(
            team
            for teams in state.division_teams.values()
            for team in teams
            if team.name != state.current_team.name
        )
        forged_player = Player(
            name="Jogador Forjado",
            strength=99,
            personality="Calmo",
            is_special=True,
            salary=1,
        )
        from_team_pids = [player.pid for player in from_team.players]
        current_team_pids = [
            player.pid for player in state.current_team.players
        ]
        from_team_money = from_team.money
        current_team_money = state.current_team.money

        result = state.transfer_player(
            from_team,
            state.current_team,
            forged_player,
        )

        self.assertFalse(result["success"])
        self.assertEqual(
            result["reason"],
            "Jogador não pertence ao time vendedor",
        )
        self.assertEqual(
            [player.pid for player in from_team.players],
            from_team_pids,
        )
        self.assertEqual(
            [player.pid for player in state.current_team.players],
            current_team_pids,
        )
        self.assertEqual(from_team.money, from_team_money)
        self.assertEqual(state.current_team.money, current_team_money)

    def test_route_rejects_forged_player_after_session_reload_without_changes(self):
        state = self.start_game()
        state.current_team.money = 10**9
        from_team = next(
            team
            for teams in state.division_teams.values()
            for team in teams
            if team.name != state.current_team.name
        )
        forged_player = state.current_team.players[0]
        from_team_pids = [player.pid for player in from_team.players]
        current_team_pids = [
            player.pid for player in state.current_team.players
        ]
        from_team_money = from_team.money
        current_team_money = state.current_team.money
        self.store_state(state)

        response = self.client.post(
            "/make_transfer",
            data={
                "player_pid": forged_player.pid,
                "from_team": from_team.name,
            },
            follow_redirects=True,
        )

        self.assertEqual(response.status_code, 200)
        with self.client.session_transaction() as flask_session:
            flashes = flask_session.get("_flashes", [])
        self.assertIn(
            ("error", "Jogador ou time não encontrado."),
            [tuple(flash) for flash in flashes],
        )

        reloaded = self.session_state()
        reloaded_from_team = next(
            team
            for teams in reloaded.division_teams.values()
            for team in teams
            if team.name == from_team.name
        )
        self.assertEqual(
            [player.pid for player in reloaded_from_team.players],
            from_team_pids,
        )
        self.assertEqual(
            [player.pid for player in reloaded.current_team.players],
            current_team_pids,
        )
        self.assertEqual(reloaded_from_team.money, from_team_money)
        self.assertEqual(reloaded.current_team.money, current_team_money)

    def test_self_transfer_request_keeps_club_state_unchanged(self):
        state = self.start_game()
        state.current_team.money = 10**9
        player = state.current_team.players[0]
        roster_pids = [roster_player.pid
                       for roster_player in state.current_team.players]
        current_team_money = state.current_team.money
        current_team_morale = state.current_team.morale
        achievements = state.manager.to_dict()["achievements"]
        self.store_state(state)

        response = self.client.post(
            "/make_transfer",
            data={
                "player_pid": player.pid,
                "from_team": state.current_team.name,
            },
        )

        self.assertEqual(response.status_code, 302)
        updated = self.session_state()
        self.assertEqual(
            [roster_player.pid for roster_player in updated.current_team.players],
            roster_pids,
        )
        self.assertEqual(updated.current_team.money, current_team_money)
        self.assertEqual(updated.current_team.morale, current_team_morale)
        self.assertEqual(updated.manager.to_dict()["achievements"], achievements)

    def test_special_player_transfer_uses_integer_premium_from_market_listing(self):
        state = self.start_game()
        state.current_team.money = 10**9
        player, from_team, displayed_fee = next(
            (
                listed_player,
                listed_team,
                fee,
            )
            for listed_player, listed_team, fee in state.get_available_players()
            if listed_player.is_special
        )
        base_fee = player.strength * 100000 + player.salary * 12
        self.assertIsInstance(displayed_fee, int)
        self.assertEqual(displayed_fee, int(base_fee * 1.5))

        from_team_money = from_team.money
        current_team_money = state.current_team.money
        self.store_state(state)

        response = self.client.post(
            "/make_transfer",
            data={
                "player_pid": player.pid,
                "from_team": from_team.name,
                # The server must use the special player's listed fee.
                "transfer_fee": "1",
            },
        )
        self.assertEqual(response.status_code, 302)

        updated = self.session_state()
        updated_from_team = next(
            team
            for teams in updated.division_teams.values()
            for team in teams
            if team.name == from_team.name
        )
        self.assertEqual(
            updated.current_team.money,
            current_team_money - displayed_fee,
        )
        self.assertEqual(
            updated_from_team.money,
            from_team_money + displayed_fee,
        )
        self.assertIn(
            player.pid,
            {transferred.pid for transferred in updated.current_team.players},
        )
        self.assertNotIn(
            player.pid,
            {remaining.pid for remaining in updated_from_team.players},
        )

    def test_transfer_into_full_squad_keeps_rosters_and_balances_unchanged(self):
        state = self.start_game()
        state.current_team.money = 10**9
        while len(state.current_team.players) < MAX_MAIN_SQUAD_SIZE:
            replacement = copy.deepcopy(state.current_team.players[0])
            replacement.pid = f"full-squad-{len(state.current_team.players)}"
            state.current_team.players.append(replacement)

        from_team = next(
            team
            for teams in state.division_teams.values()
            for team in teams
            if team.name != state.current_team.name
        )
        player = from_team.players[0]
        current_team_money = state.current_team.money
        from_team_money = from_team.money
        current_team_pids = [roster_player.pid for roster_player in state.current_team.players]
        from_team_pids = [roster_player.pid for roster_player in from_team.players]
        self.store_state(state)

        response = self.client.post(
            "/make_transfer",
            data={
                "player_pid": player.pid,
                "from_team": from_team.name,
                "transfer_fee": "1",
            },
        )
        self.assertEqual(response.status_code, 302)

        updated = self.session_state()
        updated_from_team = next(
            team
            for teams in updated.division_teams.values()
            for team in teams
            if team.name == from_team.name
        )
        self.assertEqual(updated.current_team.money, current_team_money)
        self.assertEqual(updated_from_team.money, from_team_money)
        self.assertEqual(
            [roster_player.pid for roster_player in updated.current_team.players],
            current_team_pids,
        )
        self.assertEqual(
            [roster_player.pid for roster_player in updated_from_team.players],
            from_team_pids,
        )

    def test_unaffordable_transfer_keeps_rosters_and_balances_unchanged(self):
        state = self.start_game()
        from_team = next(
            team
            for teams in state.division_teams.values()
            for team in teams
            if team.name != state.current_team.name
        )
        player = next(
            player
            for player in from_team.players
            if player.is_special
        )
        transfer_fee = state.calculate_transfer_fee(player)
        state.current_team.money = (
            transfer_fee + (player.salary * 12) - 1
        )

        current_team_money = state.current_team.money
        from_team_money = from_team.money
        current_team_pids = [roster_player.pid for roster_player in state.current_team.players]
        from_team_pids = [roster_player.pid for roster_player in from_team.players]
        self.store_state(state)

        response = self.client.post(
            "/make_transfer",
            data={
                "player_pid": player.pid,
                "from_team": from_team.name,
                "transfer_fee": str(transfer_fee),
            },
        )
        self.assertEqual(response.status_code, 302)

        updated = self.session_state()
        updated_from_team = next(
            team
            for teams in updated.division_teams.values()
            for team in teams
            if team.name == from_team.name
        )
        self.assertEqual(updated.current_team.money, current_team_money)
        self.assertEqual(updated_from_team.money, from_team_money)
        self.assertEqual(
            [roster_player.pid for roster_player in updated.current_team.players],
            current_team_pids,
        )
        self.assertEqual(
            [roster_player.pid for roster_player in updated_from_team.players],
            from_team_pids,
        )

    def test_youth_promotion_is_rejected_when_squad_is_full(self):
        state = self.start_game()
        state.current_team.money = 10**9
        while len(state.current_team.players) < MAX_MAIN_SQUAD_SIZE:
            replacement = copy.deepcopy(state.current_team.players[0])
            replacement.pid = f"full-squad-{len(state.current_team.players)}"
            state.current_team.players.append(replacement)
        youth_player = state.current_team.youth_players[0]
        player_pids = [player.pid for player in state.current_team.players]
        youth_pids = [player.pid for player in state.current_team.youth_players]
        self.store_state(state)

        response = self.client.post(
            "/promote_youth",
            data={"player_pid": youth_player.pid},
        )
        self.assertEqual(response.status_code, 302)

        updated = self.session_state()
        self.assertEqual(
            [player.pid for player in updated.current_team.players],
            player_pids,
        )
        self.assertEqual(
            [player.pid for player in updated.current_team.youth_players],
            youth_pids,
        )

    def test_automatic_transfer_is_rejected_when_destination_is_full(self):
        state = self.start_game()
        full_team = state.current_team
        while len(full_team.players) < MAX_MAIN_SQUAD_SIZE:
            replacement = copy.deepcopy(full_team.players[0])
            replacement.pid = f"full-squad-{len(full_team.players)}"
            full_team.players.append(replacement)

        other_team = next(
            team
            for teams in state.division_teams.values()
            for team in teams
            if team.name != full_team.name
        )
        full_team.points = 100
        full_team.wins = 100
        full_team.matches_played = 100
        other_team.points = 0
        other_team.wins = 0
        other_team.matches_played = 100
        full_team_pids = [player.pid for player in full_team.players]
        other_team_pids = [player.pid for player in other_team.players]

        with patch("game_logic.random.random", return_value=0.0):
            state._process_ai_transfers(full_team, other_team)

        self.assertEqual(
            [player.pid for player in full_team.players],
            full_team_pids,
        )
        self.assertEqual(
            [player.pid for player in other_team.players],
            other_team_pids,
        )

    def test_automatic_special_player_transfer_uses_calculated_integer_fee(self):
        state = self.start_game()
        buyer, seller = [
            team
            for teams in state.division_teams.values()
            for team in teams
            if team.name != state.current_team.name
        ][:2]
        special_player = next(
            player for player in seller.players if player.is_special
        )
        buyer.points = 100
        buyer.wins = 100
        buyer.matches_played = 100
        seller.points = 0
        seller.wins = 0
        seller.matches_played = 100

        expected_fee = GameState.calculate_transfer_fee(special_player)
        base_fee = (
            special_player.strength * 100000
            + special_player.salary * 12
        )
        self.assertIsInstance(expected_fee, int)
        self.assertEqual(expected_fee, int(base_fee * 1.5))

        buyer.money = expected_fee + special_player.salary * 12
        buyer_money = buyer.money
        seller_money = seller.money

        with (
            patch("game_logic.random.random", return_value=0.0),
            patch(
                "game_logic.random.choice",
                return_value=special_player,
            ),
            patch.object(
                state,
                "calculate_transfer_fee",
                wraps=GameState.calculate_transfer_fee,
            ) as calculate_fee,
        ):
            state._process_ai_transfers(buyer, seller)

        calculate_fee.assert_called_once_with(special_player)
        self.assertEqual(buyer.money, buyer_money - expected_fee)
        self.assertEqual(seller.money, seller_money + expected_fee)
        self.assertIn(special_player, buyer.players)
        self.assertNotIn(special_player, seller.players)

    def test_match_stops_at_halftime_and_applies_selected_substitutions(self):
        state = self.start_game()
        response = self.client.post(
            "/simulate_match",
            data={"tactic": "Equilibrado"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Partida ao Vivo", response.data)
        with self.client.session_transaction() as flask_session:
            self.assertIn("pending_match", flask_session)
            pending_match = copy.deepcopy(flask_session["pending_match"])
        self.assertTrue(
            any(
                event["type"] == "whistle"
                and "intervalo" in event["description"].lower()
                for event in pending_match["events"]
            )
        )
        self.assertTrue(
            any(event["type"] in {"chance", "foul"} for event in pending_match["events"])
        )
        self.assertEqual(self.client.get("/match").status_code, 200)

        starters = [player for player in state.current_team.players if player.is_starter]
        reserves = [player for player in state.current_team.players if not player.is_starter]
        response = self.client.post(
            "/finish_match",
            data={
                "decision": "substitute",
                "sub_out_pid": starters[0].pid,
                "sub_in_pid": reserves[0].pid,
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Partida ao Vivo", response.data)
        self.assertIn(b"2\xc2\xba TEMPO", response.data)
        response = self.client.post("/complete_match")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Resultado da Partida", response.data)
        with self.client.session_transaction() as flask_session:
            self.assertNotIn("pending_match", flask_session)
        updated = self.session_state()
        self.assertFalse(
            next(
                player for player in updated.current_team.players
                if player.pid == starters[0].pid
            ).is_starter
        )
        self.assertTrue(
            next(
                player for player in updated.current_team.players
                if player.pid == reserves[0].pid
            ).is_starter
        )

    def test_promoting_last_youth_player_keeps_one_eligible_player(self):
        state = self.start_game()
        state.current_team.youth_players = state.current_team.youth_players[:1]
        youth_pid = state.current_team.youth_players[0].pid
        self.store_state(state)

        response = self.client.post(
            "/promote_youth",
            data={"player_pid": youth_pid},
        )

        self.assertEqual(response.status_code, 302)
        updated = self.session_state()
        self.assertEqual(len(updated.current_team.youth_players), 1)
        self.assertNotEqual(
            updated.current_team.youth_players[0].pid,
            youth_pid,
        )
        self.assertEqual(
            len({
                player.pid
                for player in updated.current_team.players
                + updated.current_team.youth_players
            }),
            len(updated.current_team.players)
            + len(updated.current_team.youth_players),
        )

    def test_fourteen_round_season_transitions_to_next_season(self):
        self.start_game()

        for expected_round in range(1, 15):
            response = self.client.post(
                "/simulate_match",
                data={"tactic": "Equilibrado"},
            )
            with self.subTest(round=expected_round):
                self.assertEqual(response.status_code, 200)
                self.assertIn(b"Partida ao Vivo", response.data)
                self.assertEqual(self.session_state().current_round, expected_round)
            response = self.client.post(
                "/finish_match",
                data={"decision": "continue"},
            )
            self.assertEqual(response.status_code, 200)
            self.assertIn(b"Partida ao Vivo", response.data)
            response = self.client.post("/complete_match")
            self.assertEqual(response.status_code, 200)
            self.assertIn(b"Resultado da Partida", response.data)

        completed_season = self.session_state()
        self.assertEqual(completed_season.seasons_played, 0)
        self.assertEqual(completed_season.current_round, 14)

        # The next click exercises the route's end-season branch, creates new
        # fixtures, and simulates round one of the following season.
        response = self.client.post(
            "/simulate_match",
            data={"tactic": "Defensivo"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Partida ao Vivo", response.data)
        response = self.client.post(
            "/finish_match",
            data={"decision": "continue"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Partida ao Vivo", response.data)
        response = self.client.post("/complete_match")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Resultado da Partida", response.data)
        next_season = self.session_state()
        self.assertEqual(next_season.seasons_played, 1)
        self.assertEqual(next_season.current_round, 1)
        self.assertEqual(next_season.current_team.matches_played, 1)
        with self.client.session_transaction() as flask_session:
            self.assertLessEqual(len(flask_session["all_round_results"]), 5)

    def test_legacy_session_without_youth_squads_or_player_ids_loads(self):
        """Old sessions are upgraded consistently across GET and POST routes."""
        state = GameState(SERIE_F_TEAM_ID, initial_data)
        state.generate_fixtures()
        legacy = state.to_dict()

        def remove_legacy_fields(team_data):
            team_data.pop("youth_players", None)
            for player in team_data["players"]:
                player.pop("pid", None)

        for team_list in legacy["division_teams"].values():
            for team_data in team_list:
                remove_legacy_fields(team_data)
        for team_data in legacy["extra_teams"]:
            remove_legacy_fields(team_data)
        remove_legacy_fields(legacy["current_team"])

        first_load = GameState.from_dict(copy.deepcopy(legacy))
        second_load = GameState.from_dict(copy.deepcopy(legacy))
        self.assertGreaterEqual(len(first_load.current_team.youth_players), 1)
        self.assertLessEqual(len(first_load.current_team.youth_players), 7)
        self.assertEqual(
            [p.pid for p in first_load.current_team.youth_players],
            [p.pid for p in second_load.current_team.youth_players],
        )
        self.assertTrue(all(player.pid for player in first_load.current_team.players))
        self.assertEqual(
            len({player.pid for player in first_load.current_team.players}),
            len(first_load.current_team.players),
        )

        with self.client.session_transaction() as flask_session:
            flask_session["game_state"] = copy.deepcopy(legacy)
        response = self.client.get("/game")
        self.assertEqual(response.status_code, 200)

        response = self.client.post(
            "/promote_youth",
            data={"player_pid": first_load.current_team.youth_players[0].pid},
        )
        self.assertEqual(response.status_code, 302)
        upgraded = self.session_state()
        self.assertEqual(len(upgraded.current_team.players), 15)
        self.assertGreaterEqual(len(upgraded.current_team.youth_players), 1)
        self.assertLessEqual(len(upgraded.current_team.youth_players), 7)

        oversized_legacy = copy.deepcopy(legacy)
        oversized_legacy["current_team"]["youth_players"] = (
            first_load.current_team.to_dict()["youth_players"] * 3
        )
        migrated_oversized = GameState.from_dict(oversized_legacy)
        self.assertGreaterEqual(
            len(migrated_oversized.current_team.youth_players), 1
        )
        self.assertLessEqual(
            len(migrated_oversized.current_team.youth_players), 7
        )

        oversized_main = copy.deepcopy(legacy)
        original_players = oversized_main["current_team"]["players"]
        oversized_main["current_team"]["players"] = (
            original_players + copy.deepcopy(original_players)
        )
        migrated_main = GameState.from_dict(oversized_main)
        self.assertEqual(
            len(migrated_main.current_team.players), MAX_MAIN_SQUAD_SIZE
        )
        self.assertEqual(
            [player.name for player in migrated_main.current_team.players],
            [
                player["name"]
                for player in oversized_main["current_team"]["players"]
            ][:MAX_MAIN_SQUAD_SIZE],
        )
        self.assertEqual(
            len(migrated_main.current_team.youth_players),
            len(first_load.current_team.youth_players),
        )

    def test_legacy_duplicate_players_get_stable_unique_pids(self):
        """Equivalent legacy players remain addressable by their repaired pids."""
        state = GameState(SERIE_F_TEAM_ID, initial_data)
        legacy = state.to_dict()
        players = legacy["current_team"]["players"]

        # Older saves did not contain pids. Make two records equivalent in all
        # stable player attributes while keeping one on the bench so the
        # lineup action can prove it resolved the requested duplicate.
        players[1] = copy.deepcopy(players[0])
        players[1]["is_starter"] = False
        players[0].pop("pid", None)
        players[1].pop("pid", None)

        first_load = GameState.from_dict(copy.deepcopy(legacy))
        second_load = GameState.from_dict(copy.deepcopy(legacy))
        first_players = first_load.current_team.players
        second_players = second_load.current_team.players
        first_pids = [player.pid for player in first_players]
        second_pids = [player.pid for player in second_players]

        self.assertEqual(len(first_pids), len(set(first_pids)))
        self.assertEqual(first_pids, second_pids)
        self.assertNotEqual(first_players[0].pid, first_players[1].pid)
        self.assertEqual(first_players[0].name, first_players[1].name)

        with self.client.session_transaction() as flask_session:
            flask_session["game_state"] = copy.deepcopy(legacy)

        response = self.client.post(
            "/update_lineup",
            data={"player_pid": first_players[1].pid},
        )
        self.assertEqual(response.status_code, 302)

        updated = self.session_state().current_team.players
        updated_by_pid = {player.pid: player for player in updated}
        self.assertTrue(updated_by_pid[first_players[0].pid].is_starter)
        self.assertTrue(updated_by_pid[first_players[1].pid].is_starter)

    def test_transfer_uses_repaired_pid_for_legacy_duplicate_players(self):
        """A transfer moves only the duplicate selected by its repaired pid."""
        state = GameState(SERIE_F_TEAM_ID, initial_data)
        state.current_team.money = 10**9
        legacy = state.to_dict()
        source_data = next(
            team
            for teams in legacy["division_teams"].values()
            for team in teams
            if team["name"] != legacy["current_team"]["name"]
        )
        players = source_data["players"]

        # Older saves could contain equivalent records without pids. Keep the
        # first record as the ambiguous name match and select the second one.
        players[1] = copy.deepcopy(players[0])
        players[1]["is_starter"] = False
        players[0].pop("pid", None)
        players[1].pop("pid", None)

        repaired = GameState.from_dict(copy.deepcopy(legacy))
        source = next(
            team
            for teams in repaired.division_teams.values()
            for team in teams
            if team.name == source_data["name"]
        )
        name_match = source.players[0]
        selected = source.players[1]
        self.assertEqual(name_match.name, selected.name)
        self.assertNotEqual(name_match.pid, selected.pid)

        with self.client.session_transaction() as flask_session:
            flask_session["game_state"] = copy.deepcopy(legacy)

        response = self.client.post(
            "/make_transfer",
            data={
                "player_pid": selected.pid,
                "from_team": source.name,
            },
        )
        self.assertEqual(response.status_code, 302)

        updated = self.session_state()
        updated_source = next(
            team
            for teams in updated.division_teams.values()
            for team in teams
            if team.name == source.name
        )
        current_pids = {player.pid for player in updated.current_team.players}
        source_pids = {player.pid for player in updated_source.players}
        self.assertIn(selected.pid, current_pids)
        self.assertNotIn(selected.pid, source_pids)
        self.assertIn(name_match.pid, source_pids)
        self.assertNotIn(name_match.pid, current_pids)

    def test_explicit_duplicate_players_get_stable_unique_pids(self):
        """Malformed saves with repeated explicit pids remain selectable."""
        state = GameState(SERIE_F_TEAM_ID, initial_data)
        malformed = state.to_dict()
        players = malformed["current_team"]["players"]
        players[1] = copy.deepcopy(players[0])
        players[1]["is_starter"] = False
        players[0]["pid"] = "repeated-player-pid"
        players[1]["pid"] = "repeated-player-pid"

        first_load = GameState.from_dict(copy.deepcopy(malformed))
        second_load = GameState.from_dict(copy.deepcopy(malformed))
        first_players = first_load.current_team.players
        second_players = second_load.current_team.players
        first_pids = [player.pid for player in first_players]
        second_pids = [player.pid for player in second_players]

        self.assertEqual(len(first_pids), len(set(first_pids)))
        self.assertEqual(first_pids, second_pids)
        self.assertEqual(first_players[0].pid, "repeated-player-pid")
        self.assertNotEqual(first_players[0].pid, first_players[1].pid)

        with self.client.session_transaction() as flask_session:
            flask_session["game_state"] = copy.deepcopy(malformed)

        response = self.client.post(
            "/update_lineup",
            data={"player_pid": first_players[1].pid},
        )
        self.assertEqual(response.status_code, 302)

        updated = self.session_state().current_team.players
        updated_by_pid = {player.pid: player for player in updated}
        self.assertTrue(updated_by_pid[first_players[0].pid].is_starter)
        self.assertTrue(updated_by_pid[first_players[1].pid].is_starter)

    def test_duplicate_pids_across_match_teams_keep_stats_and_pages_distinct(self):
        """A malformed save cannot merge opposing players' match statistics."""
        state = GameState(SERIE_F_TEAM_ID, initial_data)
        state.generate_fixtures()
        home_team, away_team = state.get_next_match()
        opponent_name = (
            away_team.name
            if home_team.name == state.current_team.name
            else home_team.name
        )
        malformed = state.to_dict()
        shared_pid = "repeated-across-teams"
        malformed["current_team"]["players"][0]["pid"] = shared_pid
        for team_data in malformed["division_teams"][state.current_team.division]:
            if team_data["name"] == state.current_team.name:
                team_data["players"][0]["pid"] = shared_pid
            elif team_data["name"] == opponent_name:
                team_data["players"][0]["pid"] = shared_pid

        first_load = GameState.from_dict(copy.deepcopy(malformed))
        second_load = GameState.from_dict(copy.deepcopy(malformed))
        first_opponent = next(
            team for team in first_load.division_teams[state.current_team.division]
            if team.name == opponent_name
        )
        second_opponent = next(
            team for team in second_load.division_teams[state.current_team.division]
            if team.name == opponent_name
        )
        first_current_player = first_load.current_team.players[0]
        second_current_player = second_load.current_team.players[0]

        self.assertEqual(first_current_player.pid, shared_pid)
        self.assertNotEqual(first_opponent.players[0].pid, shared_pid)
        self.assertEqual(
            first_opponent.players[0].pid,
            second_opponent.players[0].pid,
        )
        self.assertEqual(first_current_player.pid, second_current_player.pid)

        random.seed(13)
        first_load.simulate_match()
        match_record = first_load.match_history[-1]
        current_stats = match_record.player_stats[first_current_player.pid]
        opponent_stats = match_record.player_stats[first_opponent.players[0].pid]
        self.assertEqual(current_stats["team"], state.current_team.name)
        self.assertEqual(opponent_stats["team"], opponent_name)

        all_stats = first_load.get_player_stats()
        self.assertEqual(all_stats[first_current_player.pid]["team"],
                         state.current_team.name)
        self.assertEqual(all_stats[first_opponent.players[0].pid]["team"],
                         opponent_name)

        self.store_state(first_load)
        reloaded = self.session_state()
        reloaded_opponent = next(
            team for team in reloaded.division_teams[state.current_team.division]
            if team.name == opponent_name
        )
        reloaded_current_player = reloaded.current_team.players[0]
        reloaded_opponent_player = reloaded_opponent.players[0]
        reloaded_stats = reloaded.match_history[-1].player_stats
        self.assertEqual(
            reloaded_stats[reloaded_current_player.pid]["team"],
            state.current_team.name,
        )
        self.assertEqual(
            reloaded_stats[reloaded_opponent_player.pid]["team"],
            opponent_name,
        )

        stats_page = self.client.get("/player_stats")
        self.assertEqual(stats_page.status_code, 200)
        self.assertIn(first_current_player.name.encode(), stats_page.data)

        history_page = self.client.get("/match_history")
        self.assertEqual(history_page.status_code, 200)
        history_html = history_page.get_data(as_text=True)
        self.assertIn(first_current_player.name, history_html)
        self.assertIn(first_opponent.players[0].name, history_html)
        self.assertIn(
            f"{first_current_player.name}</td>\n"
            f"                                        <td>{state.current_team.name}</td>",
            history_html,
        )
        self.assertIn(
            f"{first_opponent.players[0].name}</td>\n"
            f"                                        <td>{opponent_name}</td>",
            history_html,
        )

    def test_legacy_match_history_stats_follow_repaired_team_ids(self):
        """Legacy stats use embedded team/name data after pid repair."""
        state = GameState(SERIE_F_TEAM_ID, initial_data)
        state.generate_fixtures()
        home_team, away_team = state.get_next_match()
        opponent_name = (
            away_team.name
            if home_team.name == state.current_team.name
            else home_team.name
        )
        malformed = state.to_dict()
        shared_pid = "legacy-repeated-across-teams"
        current_name = state.current_team.players[0].name
        current_position = state.current_team.players[0].position
        opponent_position = next(
            team.players[0].position
            for team in state.division_teams[state.current_team.division]
            if team.name == opponent_name
        )
        opponent_name_for_stat = next(
            team.players[0].name
            for team in state.division_teams[state.current_team.division]
            if team.name == opponent_name
        )
        for team_data in malformed["division_teams"][state.current_team.division]:
            if team_data["name"] in {state.current_team.name, opponent_name}:
                team_data["players"][0]["pid"] = shared_pid
        malformed["current_team"]["players"][0]["pid"] = shared_pid
        malformed["match_history"] = [
            {
                "home_team": state.current_team.name,
                "away_team": opponent_name,
                "score": [1, 0],
                "date": "2026-09-13T12:00:00",
                "division": state.current_team.division,
                "round": 1,
                "season": 0,
                "player_stats": {
                    shared_pid: {
                        "pid": shared_pid,
                        "name": current_name,
                        "team": state.current_team.name,
                        "position": current_position,
                        "goals": 1,
                    }
                },
                "events": [],
            },
            {
                "home_team": opponent_name,
                "away_team": state.current_team.name,
                "score": [1, 0],
                "date": "2026-09-13T13:00:00",
                "division": state.current_team.division,
                "round": 2,
                "season": 0,
                "player_stats": {
                    shared_pid: {
                        "pid": shared_pid,
                        "name": opponent_name_for_stat,
                        "team": opponent_name,
                        "position": opponent_position,
                        "goals": 1,
                    }
                },
                "events": [],
            },
        ]

        first_load = GameState.from_dict(copy.deepcopy(malformed))
        second_load = GameState.from_dict(copy.deepcopy(malformed))
        first_opponent = next(
            team for team in first_load.division_teams[state.current_team.division]
            if team.name == opponent_name
        )
        first_current_player = first_load.current_team.players[0]
        first_opponent_player = first_opponent.players[0]

        self.assertEqual(
            first_load.match_history[0].player_stats[
                first_current_player.pid
            ]["team"],
            state.current_team.name,
        )
        self.assertEqual(
            first_load.match_history[1].player_stats[
                first_opponent_player.pid
            ]["team"],
            opponent_name,
        )
        self.assertEqual(
            first_load.match_history[1].player_stats[
                first_opponent_player.pid
            ]["pid"],
            first_opponent_player.pid,
        )
        self.assertEqual(
            first_load.to_dict()["match_history"],
            second_load.to_dict()["match_history"],
        )
        reloaded = GameState.from_dict(first_load.to_dict())
        self.assertEqual(
            first_load.to_dict()["match_history"],
            reloaded.to_dict()["match_history"],
        )


if __name__ == "__main__":
    unittest.main()