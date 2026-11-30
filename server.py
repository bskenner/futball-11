"""
Futball 11 — servidor único (Flask, porta 5000).

  /            menu principal (portal/index.html)
  /jogador/    Modo Jogador: jogo 3D (build do Vite em jogador_build/, versionado)
  /treinador/  Modo Treinador: BEFOOT (app Flask original em treinador/)
  /static/...  arquivos estáticos do BEFOOT (o BEFOOT usa caminhos /static absolutos)

O código Python do BEFOOT não foi alterado: ele é montado sob /treinador
com o DispatcherMiddleware do Werkzeug, então url_for() já gera os links certos.
"""
import os
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
TREINADOR = os.path.join(ROOT, "treinador")
DIST = os.path.join(ROOT, "jogador_build")  # build do Vite versionado no repo
PORTAL = os.path.join(ROOT, "portal")

# BEFOOT precisa de um banco SQLAlchemy. No Replit original vinha do
# DATABASE_URL (PostgreSQL); sem ele, usamos um SQLite local.
os.environ.setdefault("DATABASE_URL", "sqlite:///" + os.path.join(TREINADOR, "befoot.db"))

# BEFOOT usa caminhos relativos (data/initial_data.json, flask_session/).
os.chdir(TREINADOR)
sys.path.insert(0, TREINADOR)

from app import app as befoot_app  # noqa: E402
from flask import Flask, abort, redirect, send_from_directory  # noqa: E402
from werkzeug.middleware.dispatcher import DispatcherMiddleware  # noqa: E402

portal = Flask(__name__, static_folder=None)


@portal.route("/")
def menu():
    return send_from_directory(PORTAL, "index.html")


@portal.route("/portal/<path:filename>")
def portal_asset(filename):
    return send_from_directory(PORTAL, filename)


@portal.route("/jogador")
def jogador_slash():
    return redirect("/jogador/")


@portal.route("/jogador/")
@portal.route("/jogador/<path:filename>")
def jogador(filename="index.html"):
    if not os.path.isfile(os.path.join(DIST, "index.html")):
        return (
            "<h1>Modo Jogador ainda não foi compilado</h1>"
            "<p>Rode <code>npm install &amp;&amp; npm run build</code> e recarregue.</p>",
            503,
        )
    return send_from_directory(DIST, filename)


@portal.route("/treinador")
def treinador_slash():
    return redirect("/treinador/")


@portal.route("/static/<path:filename>")
def befoot_static(filename):
    return send_from_directory(os.path.join(TREINADOR, "static"), filename)


@portal.route("/favicon.ico")
def favicon():
    if os.path.isfile(os.path.join(DIST, "favicon.svg")):
        return send_from_directory(DIST, "favicon.svg")
    abort(404)


application = DispatcherMiddleware(portal, {"/treinador": befoot_app})

if __name__ == "__main__":
    from werkzeug.serving import run_simple

    port = int(os.environ.get("PORT", "5000"))
    print(f"Futball 11 em http://0.0.0.0:{port}/  (jogador: /jogador/  treinador: /treinador/)")
    run_simple("0.0.0.0", port, application, threaded=True, use_reloader=False)
