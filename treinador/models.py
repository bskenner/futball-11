from app import db
from datetime import datetime

class SavedGame(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    game_state = db.Column(db.JSON, nullable=False)
    
class Team(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    division = db.Column(db.String(1), nullable=False)
    money = db.Column(db.Integer, default=0)
    stadium_level = db.Column(db.Integer, default=1)
    training_level = db.Column(db.Integer, default=1)
    fan_satisfaction = db.Column(db.Integer, default=50)
    morale = db.Column(db.Integer, default=50)
    points = db.Column(db.Integer, default=0)
    formation = db.Column(db.String(10), default="4-4-2")
    players = db.relationship('Player', backref='team', lazy=True)

class Player(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    strength = db.Column(db.Integer, nullable=False)
    personality = db.Column(db.String(20), nullable=False)
    is_special = db.Column(db.Boolean, default=False)
    salary = db.Column(db.Integer, nullable=False)
    position = db.Column(db.String(20), default="Meio Campo")  # "Goleiro", "Zagueiro", "Meio Campo", "Atacante"
    is_starter = db.Column(db.Boolean, default=True)
    team_id = db.Column(db.Integer, db.ForeignKey('team.id'), nullable=False)

class Match(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    date = db.Column(db.DateTime, default=datetime.utcnow)
    home_team_id = db.Column(db.Integer, db.ForeignKey('team.id'), nullable=False)
    away_team_id = db.Column(db.Integer, db.ForeignKey('team.id'), nullable=False)
    home_score = db.Column(db.Integer, nullable=False)
    away_score = db.Column(db.Integer, nullable=False)
    referee_bias = db.Column(db.Integer, nullable=False)
    division = db.Column(db.String(1), nullable=False)
    round = db.Column(db.Integer, nullable=False)
