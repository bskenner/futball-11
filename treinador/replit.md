# BEFOOT - Brazilian Football Manager Simulator

## Overview

BEFOOT is a retro-style Brazilian football (soccer) management simulator with a 1990s aesthetic. Players select a team from the lower divisions (Serie F) and manage all aspects of the club to climb through the Brazilian football pyramid. The game features match simulation, player management, transfers, achievements, media reactions, and financial management - all wrapped in a nostalgic green-tinted CRT monitor interface.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

**Technology Stack**
- Flask templating engine (Jinja2) for server-side rendering
- Bootstrap 5 with dark theme for responsive layouts
- Custom CSS implementing retro 1990s CRT monitor aesthetic with VT323 monospace font
- Vanilla JavaScript for client-side interactivity
- Tone.js library for 8-bit style audio synthesis

**Design Pattern**: Traditional multi-page application (MPA) with server-side rendering. Each user action triggers a form submission that returns a newly rendered page. The interface emphasizes a retro gaming experience with:
- Green-tinted color scheme reminiscent of old monitors
- Scanline effects and CRT screen borders
- Custom retro UI components (buttons, selects, cards)
- Font Awesome icons for visual elements

**Key UI Components**:
- Game view (main dashboard)
- Match simulation with real-time animation
- Team management screens
- Transfer market
- Player statistics
- Achievement system
- Media/press coverage
- Manager profile customization

### Backend Architecture

**Framework**: Flask web application with session-based state management

**State Management**: 
- Primary game state stored in Flask server-side sessions using filesystem backend
- Session configured for 30-minute timeout
- Game state serialized to JSON for persistence
- `GameState` dataclass manages core game logic and simulation

**Core Components**:
1. **app.py** - Flask application setup, configuration, and route handlers
2. **game_logic.py** - Game simulation engine containing:
   - `GameState` dataclass for managing team state
   - Match simulation algorithms
   - Achievement system (`Achievement` class)
   - Media news system (`MediaNews` NamedTuple)
   - Match history (`MatchRecord` NamedTuple)
3. **models.py** - SQLAlchemy ORM models for persistence
4. **main.py** - Application entry point

**Game Logic Architecture**: The game uses a turn-based simulation model where each "turn" represents a match day. The `GameState` object orchestrates:
- Match outcome calculations based on team strength, player stats, morale
- Financial management (salaries, transfers, stadium improvements)
- Player development and team progression
- Achievement tracking and unlocking
- Media sentiment generation

### Data Storage Solutions

**Primary Database**: SQLAlchemy with configurable database URI (supports PostgreSQL, SQLite, etc.)

**Database Models**:
1. **SavedGame** - Stores serialized game state snapshots (JSON column)
2. **Team** - Team entities with financial and facility data
3. **Player** - Player entities with stats and attributes
4. **Match** - Match history records

**Session Storage**: Flask-Session with filesystem backend for active game state

**Static Data**: 
- `data/initial_data.json` - Contains initial team rosters, player data, and league configuration
- Structured JSON with teams, coaches, and player attributes

**Data Flow**:
- Initial data loaded from JSON on application startup
- Active game state maintained in server sessions
- Periodic snapshots can be saved to database via SavedGame model
- Match results and player stats accumulated in session state

### External Dependencies

**Python Libraries**:
- **Flask** (3.x) - Web framework
- **Flask-SQLAlchemy** - ORM and database abstraction
- **Flask-Session** - Server-side session management
- **SQLAlchemy** - Database toolkit with DeclarativeBase pattern

**Frontend Libraries**:
- **Bootstrap 5.3** - UI framework with dark theme variant
- **Font Awesome 6.4** - Icon library
- **Tone.js 14.8** - Web Audio API library for synthesizing retro game sounds
- **Google Fonts** (VT323) - Retro monospace font

**Third-Party Services**:
- Database service (PostgreSQL recommended for production, configured via DATABASE_URL environment variable)
- No external APIs or cloud services currently integrated

**Audio System**: Custom implementation using Tone.js to generate:
- Match event sounds (goals, cards, whistles)
- UI feedback sounds (clicks, upgrades)
- Crowd ambiance with dynamic intensity
- All sounds synthesized client-side, no audio file dependencies

**Environment Configuration**:
- `SESSION_SECRET` - Flask session encryption key
- `DATABASE_URL` - Database connection string
- Application defaults to development mode with fallback values