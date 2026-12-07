<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\LaptopAssignment;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class LaptopAssignmentController extends Controller
{
    private const FIELDS = ['empnum', 'ctrl_no', 'model', 'sn', 'os'];

    public function index(): JsonResponse
    {
        $assignments = LaptopAssignment::query()
            ->active()
            ->orderBy('empnum')
            ->orderBy('ctrl_no')
            ->orderBy('sn')
            ->get(self::FIELDS);

        // User is on a different connection, so resolve names in a second query.
        $users = collect();
        foreach ($assignments->pluck('empnum')->map(static fn ($number): string => trim((string) $number))
            ->filter()->unique()->chunk(500) as $numbers) {
            $users = $users->merge(User::query()
                ->whereIn('employee_no', $numbers->all())
                ->get(['employee_no', 'first_name', 'last_name']));
        }
        $names = $users->mapWithKeys(static fn (User $user): array => [
            trim((string) $user->employee_no) => trim((string) $user->first_name.' '.(string) $user->last_name),
        ]);

        return response()->json(['data' => $assignments->map(static function (LaptopAssignment $assignment) use ($names): array {
            $row = $assignment->only(self::FIELDS);
            $row['employee_name'] = $names->get(trim((string) $assignment->empnum)) ?: 'User not found';

            return $row;
        })->values()->all()]);
    }

    public function users(Request $request): JsonResponse
    {
        $validated = $request->validate(['search' => ['nullable', 'string', 'max:100']]);
        $search = trim((string) ($validated['search'] ?? ''));

        $query = User::query()->whereNotNull('employee_no')->where('employee_no', '<>', '');
        if ($search !== '') {
            foreach (preg_split('/\s+/u', $search) as $term) {
                $query->where(static function ($builder) use ($term): void {
                    $like = '%'.$term.'%';
                    $builder->where('employee_no', 'like', $like)
                        ->orWhere('first_name', 'like', $like)
                        ->orWhere('last_name', 'like', $like);
                });
            }
        }

        $users = $query->orderBy('last_name')->orderBy('first_name')
            ->orderBy('employee_no')
            ->limit($search === '' ? 5 : 20)
            ->get(['employee_no', 'first_name', 'last_name']);

        return response()->json(['data' => $users->map(static fn (User $user): array => [
            'employee_no' => (string) $user->employee_no,
            'name' => trim((string) $user->first_name.' '.(string) $user->last_name),
        ])->values()->all()]);
    }

    public function store(Request $request): JsonResponse
    {
        $values = $request->validate($this->assignmentRules());
        $this->ensureUserExists($values['empnum']);

        $assignment = LaptopAssignment::query()->create($this->normalize($values));

        return response()->json(['data' => $assignment->only(self::FIELDS)], 201);
    }

    public function update(Request $request): JsonResponse
    {
        $validated = $request->validate([...$this->assignmentRules(), ...$this->originalRules()]);
        $this->ensureUserExists($validated['empnum']);
        $updated = DB::connection((new LaptopAssignment)->getConnectionName())
            ->transaction(function () use ($validated): int {
                $query = $this->matchingActiveAssignment($validated['original']);

                $matches = $query->lockForUpdate()->count();
                if ($matches !== 1) {
                    abort($matches === 0 ? 404 : 409, $matches === 0
                        ? 'Assignment no longer exists. Refresh and try again.'
                        : 'Identical assignments cannot be edited individually.');
                }

                return $query->update($this->normalize($validated));
            });

        abort_unless($updated === 1, 409, 'Assignment changed. Refresh and try again.');

        return response()->json(['data' => $this->normalize($validated)]);
    }

    public function destroy(Request $request): JsonResponse
    {
        $validated = $request->validate($this->originalRules());
        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        $deletedBy = trim((string) $user->employee_no);
        abort_if($deletedBy === '', 403, 'Your account has no employee number.');

        DB::connection((new LaptopAssignment)->getConnectionName())->transaction(function () use ($validated, $deletedBy): void {
            $query = $this->matchingActiveAssignment($validated['original']);
            $matches = $query->lockForUpdate()->count();
            if ($matches !== 1) {
                abort($matches === 0 ? 404 : 409, $matches === 0
                    ? 'Assignment no longer exists. Refresh and try again.'
                    : 'Identical assignments cannot be deleted individually.');
            }

            $query->update([
                'is_deleted' => true,
                'deleted_by' => $deletedBy,
                'deleted_at' => now(),
            ]);
        });

        return response()->json(['message' => 'Laptop assignment deleted.']);
    }

    private function originalRules(): array
    {
        $rules = [
            'original' => ['required', 'array'],
            'original.empnum' => ['required', 'string', 'max:255'],
        ];
        foreach (['ctrl_no', 'model', 'sn', 'os'] as $field) {
            $rules['original.'.$field] = ['present', 'nullable', 'string', 'max:255'];
        }

        return $rules;
    }

    private function matchingActiveAssignment(array $original): Builder
    {
        $query = LaptopAssignment::query()->active();
        foreach (self::FIELDS as $field) {
            $originalValue = $original[$field];
            if ($originalValue === null && $field !== 'empnum') {
                // Request middleware turns empty strings into null; legacy rows may contain either.
                $query->where(static fn (Builder $builder) => $builder->whereNull($field)->orWhere($field, ''));
            } else {
                $query->where($field, $originalValue);
            }
        }

        return $query;
    }

    private function ensureUserExists(string $employeeNo): void
    {
        if (! User::query()->where('employee_no', $employeeNo)->exists()) {
            throw ValidationException::withMessages(['empnum' => 'Select a user from the employee search.']);
        }
    }

    private function assignmentRules(): array
    {
        return [
            'empnum' => ['required', 'string', 'max:255'],
            'ctrl_no' => ['required', 'string', 'max:255'],
            'model' => ['required', 'string', 'max:255'],
            'sn' => ['required', 'string', 'max:255'],
            'os' => ['nullable', 'string', 'max:255'],
        ];
    }

    private function normalize(array $values): array
    {
        return [
            'empnum' => trim($values['empnum']),
            'ctrl_no' => trim($values['ctrl_no']),
            'model' => trim($values['model']),
            'sn' => trim($values['sn']),
            'os' => ($os = trim((string) ($values['os'] ?? ''))) === '' ? null : $os,
        ];
    }
}
