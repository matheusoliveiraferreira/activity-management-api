"""Exporta indicadores do Kronos para arquivos Excel consumidos pelo Power BI."""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
from collections import defaultdict
from datetime import datetime, time, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter


BASE_DIR = Path(__file__).resolve().parent
DEFAULT_DATABASE = BASE_DIR / "kronos.db"
DEFAULT_OUTPUT_DIR = BASE_DIR / "power_bi"
LOCAL_TZ = ZoneInfo("America/Sao_Paulo")


def parse_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(LOCAL_TZ).replace(tzinfo=None)


def parse_deadline(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(LOCAL_TZ).replace(tzinfo=None)
    elif len(value.strip()) == 10:
        parsed = datetime.combine(parsed.date(), time.max)
    return parsed


def percentage(part: int, total: int) -> float:
    return part / total if total else 0.0


def prepare_sheet(sheet, headers: list[str], rows: list[list], date_columns=(), percent_columns=()):
    sheet.append(headers)
    for row in rows:
        sheet.append(row)
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = sheet.dimensions
    fill = PatternFill("solid", fgColor="1F4E78")
    for cell in sheet[1]:
        cell.font = Font(color="FFFFFF", bold=True)
        cell.fill = fill
    for column in date_columns:
        for cell in sheet[column][1:]:
            cell.number_format = "dd/mm/yyyy hh:mm:ss" if isinstance(cell.value, datetime) else "dd/mm/yyyy"
    for column in percent_columns:
        for cell in sheet[column][1:]:
            cell.number_format = "0.00%"
    widths = [len(str(header)) for header in headers]
    for row in sheet.iter_rows(min_row=2, max_row=min(sheet.max_row, 1001)):
        for index, cell in enumerate(row):
            widths[index] = max(widths[index], len(str(cell.value or "")))
    for index, width in enumerate(widths, 1):
        sheet.column_dimensions[get_column_letter(index)].width = min(width + 2, 42)


def save_atomic(workbook: Workbook, destination: Path):
    temporary = destination.with_suffix(destination.suffix + ".tmp")
    workbook.save(temporary)
    os.replace(temporary, destination)


def sheet_title(name: str, used: set[str]) -> str:
    """Retorna um nome de aba válido, único e com no máximo 31 caracteres."""
    invalid = set('[]:*?/\\')
    base = "".join("_" if character in invalid else character for character in name).strip() or "Atividade"
    base = base[:31]
    candidate = base
    index = 2
    while candidate.casefold() in used:
        suffix = f" ({index})"
        candidate = f"{base[:31 - len(suffix)]}{suffix}"
        index += 1
    used.add(candidate.casefold())
    return candidate


def export(database: Path, output_dir: Path) -> tuple[Path, Path, Path]:
    if not database.is_file():
        raise FileNotFoundError(f"Banco de dados não encontrado: {database}")
    output_dir.mkdir(parents=True, exist_ok=True)
    generated_at = datetime.now(LOCAL_TZ).replace(tzinfo=None, microsecond=0)

    uri = f"file:{database.resolve().as_posix()}?mode=ro"
    with sqlite3.connect(uri, uri=True, timeout=30) as connection:
        connection.row_factory = sqlite3.Row
        cases = connection.execute("""
            SELECT c.*, a.name AS activity_name, a.status AS activity_status,
                   a.goal, a.deadline AS activity_deadline,
                   u.name AS owner_name, u.username AS owner_username,
                   u.public_code AS owner_code
              FROM cases c
              JOIN activities a ON a.id = c.activity_id
              LEFT JOIN users u ON u.id = c.owner_id
        """).fetchall()
        activities = connection.execute("""
            SELECT a.*, u.name AS creator_name
              FROM activities a LEFT JOIN users u ON u.id = a.created_by
             ORDER BY a.name
        """).fetchall()

    productivity_rows = []
    for case in cases:
        completed = parse_datetime(case["completed_at"])
        if not completed:
            continue
        claimed = parse_datetime(case["claimed_at"])
        duration = round((completed - claimed).total_seconds() / 3600, 2) if claimed and completed >= claimed else None
        deadline = parse_deadline(case["delivery_deadline"] or case["activity_deadline"])
        productivity_rows.append([
            case["id"], completed.date(), completed, case["owner_id"] or "",
            case["owner_name"] or "Sem responsável", case["owner_username"] or "",
            case["owner_code"] or "", case["activity_id"], case["activity_name"], 1,
            claimed, duration, deadline, "Sem prazo" if not deadline else ("No prazo" if completed <= deadline else "Fora do prazo"),
            generated_at,
        ])
    productivity_rows.sort(key=lambda row: (row[1], row[4], row[8], row[0]))

    by_activity = defaultdict(list)
    for case in cases:
        by_activity[case["activity_id"]].append(case)
    activity_rows = []
    now = generated_at
    for activity in activities:
        activity_cases = by_activity[activity["id"]]
        total = len(activity_cases)
        completed = sum(bool(case["completed_at"]) for case in activity_cases)
        pending = sum(bool(case["pendency_at"]) and not case["completed_at"] for case in activity_cases)
        in_progress = sum(bool(case["owner_id"]) and not case["completed_at"] and not case["pendency_at"] for case in activity_cases)
        available = sum(not case["owner_id"] and not case["completed_at"] and not case["pendency_at"] for case in activity_cases)
        overdue = 0
        for case in activity_cases:
            deadline = parse_deadline(case["delivery_deadline"] or activity["deadline"])
            overdue += int(bool(deadline and not case["completed_at"] and now > deadline))
        goal = activity["goal"] or 0
        activity_rows.append([
            activity["id"], activity["name"], activity["description"], activity["status"],
            activity["audience"], activity["creator_name"] or "", goal, total, available,
            in_progress, pending, completed, overdue, percentage(completed, total),
            percentage(completed, goal), parse_deadline(activity["deadline"]),
            parse_datetime(activity["created_at"]), parse_datetime(activity["updated_at"]), generated_at,
        ])

    # Base no menor nível de granularidade: uma linha por caso. Os campos variáveis
    # importados das planilhas ficam disponíveis com o prefixo "Dado - ".
    data_columns = []
    seen_columns = set()
    parsed_data = {}
    for case in cases:
        try:
            values = json.loads(case["data_json"] or "{}")
        except (TypeError, json.JSONDecodeError):
            values = {}
        parsed_data[case["id"]] = values
        for column in values:
            if column not in seen_columns:
                seen_columns.add(column)
                data_columns.append(column)
    case_rows = []
    case_records = []
    for case in cases:
        completed = parse_datetime(case["completed_at"])
        claimed = parse_datetime(case["claimed_at"])
        pending_at = parse_datetime(case["pendency_at"])
        deadline = parse_deadline(case["delivery_deadline"] or case["activity_deadline"])
        if completed:
            situation = "Concluído"
        elif pending_at:
            situation = "Pendente"
        elif case["owner_id"]:
            situation = "Em tratamento"
        else:
            situation = "Disponível"
        overdue = bool(deadline and not completed and generated_at > deadline)
        duration = round((completed - claimed).total_seconds() / 3600, 2) if completed and claimed and completed >= claimed else None
        values = parsed_data[case["id"]]
        base_row = [
            case["id"], case["activity_id"], case["activity_name"], case["activity_status"],
            case["owner_id"] or "", case["owner_name"] or "Sem responsável",
            case["owner_username"] or "", case["owner_code"] or "", situation,
            case["stage"], parse_datetime(case["created_at"]), claimed, completed, pending_at,
            deadline, "Sim" if overdue else "Não", duration, case["issue_note"] or "",
            case["field_note_number"] or "", parse_datetime(case["field_started_at"]), generated_at,
        ]
        case_rows.append([*base_row, *[values.get(column, "") for column in data_columns]])
        case_records.append((case["activity_id"], base_row, values))

    productivity_file = output_dir / "produtividade.xlsx"
    wb = Workbook()
    ws = wb.active
    ws.title = "Produtividade"
    prepare_sheet(ws, [
        "ID Caso", "Data", "Concluído em", "ID Colaborador", "Colaborador", "Usuário",
        "Código", "ID Atividade", "Atividade", "Quantidade", "Assumido em",
        "Tempo de Tratamento (horas)", "Prazo", "Situação do Prazo", "Gerado em",
    ], productivity_rows, date_columns=("A", "C", "K", "M", "O"))
    save_atomic(wb, productivity_file)

    activities_file = output_dir / "acompanhamento_atividades.xlsx"
    wb = Workbook()
    ws = wb.active
    ws.title = "Atividades"
    prepare_sheet(ws, [
        "ID Atividade", "Atividade", "Descrição", "Status", "Público", "Criado por", "Meta",
        "Total de Casos", "Disponíveis", "Em Tratamento", "Pendentes", "Concluídos", "Atrasados",
        "% Conclusão", "% da Meta", "Prazo", "Criada em", "Atualizada em", "Gerado em",
    ], activity_rows, date_columns=("P", "Q", "R", "S"), percent_columns=("N", "O"))
    save_atomic(wb, activities_file)

    cases_file = output_dir / "casos_detalhados.xlsx"
    wb = Workbook()
    ws = wb.active
    ws.title = "Todos os casos"
    fixed_headers = [
        "ID Caso", "ID Atividade", "Atividade", "Status da Atividade", "ID Responsável",
        "Responsável", "Usuário", "Código", "Situação do Caso", "Etapa", "Criado em",
        "Assumido em", "Concluído em", "Pendente desde", "Prazo", "Atrasado",
        "Tempo de Tratamento (horas)", "Observação", "Número da Nota", "Início em Campo",
        "Gerado em",
    ]
    prepare_sheet(ws, [*fixed_headers, *[f"Dado - {column}" for column in data_columns]],
                  case_rows, date_columns=("K", "L", "M", "N", "O", "T", "U"))

    used_titles = {ws.title.casefold()}
    for activity in activities:
        records = [(base_row, values) for activity_id, base_row, values in case_records
                   if activity_id == activity["id"]]
        activity_columns = []
        activity_seen = set()
        for _, values in records:
            for column in values:
                if column not in activity_seen:
                    activity_seen.add(column)
                    activity_columns.append(column)
        activity_case_rows = [
            [*base_row, *[values.get(column, "") for column in activity_columns]]
            for base_row, values in records
        ]
        activity_sheet = wb.create_sheet(sheet_title(activity["name"], used_titles))
        prepare_sheet(activity_sheet,
                      [*fixed_headers, *[f"Dado - {column}" for column in activity_columns]],
                      activity_case_rows, date_columns=("K", "L", "M", "N", "O", "T", "U"))
    save_atomic(wb, cases_file)
    return productivity_file, activities_file, cases_file


def main() -> int:
    parser = argparse.ArgumentParser(description="Gera as planilhas usadas pelo Power BI.")
    parser.add_argument("--database", type=Path, default=DEFAULT_DATABASE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_DIR)
    args = parser.parse_args()
    first, second, third = export(args.database, args.output)
    print(f"Gerado: {first}")
    print(f"Gerado: {second}")
    print(f"Gerado: {third}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
