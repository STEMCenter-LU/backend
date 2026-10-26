import { type Service, ServiceRouter } from "@common/service.ts";
import { requireAuth } from "@common/auth.ts";
import { cleanText, fail, readJson, validationErrors } from "@common/http.ts";
import { AVAILABILITY_MAX_SLOTS, AVAILABILITY_STEP, WEEKDAYS } from "@common/model/user.ts";

// /api/v1/account -- the logged in user's own account
export class AccountRouter extends ServiceRouter {
    constructor(service: Service) {
        super(service, "/api/v1/account");

        // gets logged in user
        this.router.get("/", requireAuth, (ctx) => {
            ctx.response.body = { success: true, user: ctx.state.user };
        });

        // user settings, only the fields sent change ("" clears location)
        // email, school and roles can't be changed here
        this.router.post("/", requireAuth, async (ctx) => {
            const user = ctx.state.user;
            const { fields, errors } = checkSettings(await readJson(ctx), user);
            if (Object.keys(errors).length) return fail(ctx, 400, Object.values(errors)[0], { errors });

            if (fields.location === "") {
                user.set("location", undefined);
                delete fields.location;
            }
            user.set(fields);

            try {
                await user.save();
                ctx.response.body = { success: true, user };
            } catch (err) {
                const errors = validationErrors(err);
                if (!errors) throw err;
                fail(ctx, 400, Object.values(errors)[0], { errors });
            }
        });
    }
}

// body => { fields, errors }, anything that isn't an editable field is ignored
// deno-lint-ignore no-explicit-any
function checkSettings(body: any, current: { startStudyYear?: number; endStudyYear?: number }) {
    // deno-lint-ignore no-explicit-any
    const fields: Record<string, any> = {};
    const errors: Record<string, string> = {};
    if (!body || typeof body !== "object") return { fields, errors: { body: "Send the fields to change as JSON." } };
    const has = (key: string) => key in body;

    for (const key of ["firstName", "lastName"]) {
        if (!has(key)) continue;
        const value = cleanText(body[key]);
        if (!value || value.length > 50) errors[key] = `Enter your ${key === "firstName" ? "first" : "last"} name (up to 50 characters).`;
        else fields[key] = value;
    }

    if (has("program")) {
        const program = cleanText(body.program);
        if (!program || program.length > 100) errors.program = "Choose your program.";
        else fields.program = program;
    }

    // checked as a pair, the saved year stands in for the one not sent
    if (has("startStudyYear") || has("endStudyYear")) {
        const start = has("startStudyYear") ? Number(body.startStudyYear) : current.startStudyYear;
        const end = has("endStudyYear") ? Number(body.endStudyYear) : current.endStudyYear;
        if (has("startStudyYear") && !isStudyYear(start)) errors.startStudyYear = "Choose the year you started.";
        else if (has("endStudyYear") && !isStudyYear(end)) errors.endStudyYear = "Choose the year you expect to finish.";
        else if (start && end && end < start) errors.endStudyYear = "Finish can't be before you started.";
        else {
            if (has("startStudyYear")) fields.startStudyYear = start;
            if (has("endStudyYear")) fields.endStudyYear = end;
        }
    }

    if (has("location")) {
        const location = cleanText(body.location);
        if (location.length > 100) errors.location = "Keep the location to 100 characters.";
        else fields.location = location;
    }

    if (has("availability")) {
        const { week, error } = checkAvailability(body.availability);
        if (error) errors.availability = error;
        else fields.availability = week;
    }

    return { fields, errors };
}

// seven days in any order => Monday to Sunday with sorted, non-overlapping slots, or the first problem found
// deno-lint-ignore no-explicit-any
function checkAvailability(value: any): { week?: { day: string; slots: { start: number; end: number }[] }[]; error?: string } {
    if (!Array.isArray(value) || value.length !== 7) return { error: "Availability needs the seven days, Monday to Sunday." };
    const byDay = new Map(value.map((entry) => [entry?.day, entry]));
    if (!WEEKDAYS.every((day) => byDay.has(day))) return { error: "Availability needs each day once, Monday to Sunday." };

    const week = [];
    for (const day of WEEKDAYS) {
        const slots = byDay.get(day).slots ?? [];
        const name = day[0].toUpperCase() + day.slice(1);
        if (!Array.isArray(slots) || slots.length > AVAILABILITY_MAX_SLOTS) {
            return { error: `${name} can have up to ${AVAILABILITY_MAX_SLOTS} times.` };
        }

        const clean = slots.map((slot) => ({ start: Number(slot?.start), end: Number(slot?.end) }));
        for (const { start, end } of clean) {
            const onStep = (n: number) => Number.isInteger(n) && n >= 0 && n <= 1440 && n % AVAILABILITY_STEP === 0;
            if (!onStep(start) || !onStep(end)) return { error: `${name}'s times must be between midnight and midnight, on the quarter hour.` };
            if (end <= start) return { error: `${name} has a time that ends before it starts.` };
        }
        clean.sort((a, b) => a.start - b.start);
        if (clean.some((slot, i) => i > 0 && slot.start < clean[i - 1].end)) return { error: `${name} has times that overlap.` };
        week.push({ day, slots: clean });
    }
    return { week };
}

function isStudyYear(year: unknown): year is number {
    return Number.isInteger(year) && (year as number) >= 2000 && (year as number) <= 2400;
}
