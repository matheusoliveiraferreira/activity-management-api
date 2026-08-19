"""Cria uma base local de demonstração usando somente dados fictícios."""
from __future__ import annotations

import argparse
import json
import os
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

from werkzeug.security import generate_password_hash

import app as kronos


DEMO_PASSWORD = "KronosDemo@2026"


def iso(days: int = 0) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).replace(microsecond=0).isoformat()


def seed(reset: bool = False) -> None:
    if kronos.DATABASE.exists():
        with sqlite3.connect(kronos.DATABASE) as database:
            has_users = database.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'"
            ).fetchone()
            populated = has_users and database.execute("SELECT 1 FROM users LIMIT 1").fetchone()
        if populated and not reset:
            raise SystemExit("A base já contém dados. Use --reset somente em uma base descartável.")
        if reset:
            kronos.DATABASE.unlink()

    os.environ["KRONOS_ADMIN_PASSWORD"] = DEMO_PASSWORD
    kronos.init_database()
    users = [
        ("admin-demo", "admin.demo", "Marina Costa", "marina@example.com", "admin", "coordenador", "ADM-DEMO"),
        ("tec-ana", "ana.souza", "Ana Souza", "ana@example.com", "user", None, "OP-ANA"),
        ("tec-bruno", "bruno.lima", "Bruno Lima", "bruno@example.com", "user", None, "OP-BRUNO"),
        ("tec-carla", "carla.mendes", "Carla Mendes", "carla@example.com", "user", None, "OP-CARLA"),
    ]
    activities = [
        ("act-inspecao", "Inspeção de ativos", "Triagem e validação de ativos de uma rede fictícia.", "#5b3df5", ["Recebido", "Em análise", "Validado"], ["Protocolo", "Município", "Tipo de ativo", "Prioridade"], 45),
        ("act-cadastro", "Qualidade cadastral", "Tratamento de inconsistências em registros simulados.", "#06b6d4", ["Pendente", "Em correção", "Concluído"], ["Registro", "Região", "Inconsistência", "Severidade"], 30),
    ]
    with kronos.connect() as db:
        db.execute("DELETE FROM users")
        now = iso()
        db.executemany(
            """INSERT INTO users
               (id,username,name,email,password_hash,role,admin_title,public_code,active,last_seen,created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            [(uid, login, name, email, generate_password_hash(DEMO_PASSWORD), role, title, code, 1, None, now)
             for uid, login, name, email, role, title, code in users],
        )
        for aid, name, description, color, stages, columns, goal in activities:
            db.execute(
                """INSERT INTO activities
                   (id,name,description,status,color,stages,columns_json,deadline,goal,audience,created_by,inbox_folder,created_at,updated_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (aid, name, description, "active", color, json.dumps(stages, ensure_ascii=False),
                 json.dumps(columns, ensure_ascii=False), (datetime.now() + timedelta(days=30)).date().isoformat(),
                 goal, "technicians", "admin-demo", aid, now, now),
            )
            kronos.ensure_activity_inbox(db, aid, name, aid)
        owners = [None, "tec-ana", "tec-bruno", "tec-carla"]
        case_rows = []
        for activity_index, (aid, _, _, _, stages, _, _) in enumerate(activities):
            for index in range(1, 25):
                owner = owners[index % len(owners)]
                completed = index % 5 == 0
                data = ({"Protocolo": f"INS-{index:04d}", "Município": ["Vale Verde", "Santa Aurora", "Nova Esperança"][index % 3], "Tipo de ativo": ["Poste", "Chave", "Transformador"][index % 3], "Prioridade": ["Baixa", "Média", "Alta"][index % 3]} if activity_index == 0 else {"Registro": f"CAD-{index:04d}", "Região": ["Norte", "Centro", "Sul"][index % 3], "Inconsistência": ["Coordenada", "Classificação", "Duplicidade"][index % 3], "Severidade": ["Baixa", "Média", "Alta"][index % 3]})
                case_rows.append((f"{aid}-{index}", aid, json.dumps(data, ensure_ascii=False), len(stages) - 1 if completed else (1 if owner else 0), owner, iso(-12) if owner else None, iso(-index) if completed else None, (datetime.now() + timedelta(days=index % 12 + 2)).date().isoformat(), "", None, None, None, iso(-20)))
        db.executemany(
            """INSERT INTO cases
               (id,activity_id,data_json,stage,owner_id,claimed_at,completed_at,delivery_deadline,issue_note,field_note_number,field_started_at,pendency_at,created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""", case_rows,
        )
        db.commit()
    print(f"Base demo criada em: {Path(kronos.DATABASE).resolve()}")
    print(f"Login: admin.demo | Senha: {DEMO_PASSWORD}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reset", action="store_true", help="recria uma base local já populada")
    seed(parser.parse_args().reset)
