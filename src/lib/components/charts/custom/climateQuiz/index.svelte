<script>
	import { Button } from '$lib/components/ui';
	import { PUBLIC_VERSION } from '$env/static/public';
	import { page } from '$app/state';
	import { browser } from '$app/environment';

	/** @type {any[]} */
	let quizQuestions = [];
	let questionIndex = 0;
	let quizCompleted = false;

	// ID of the selected answer in the current question. Null means none selected yet.
	/** @type {any} */
	let selectedAnswerId = null;

	// Fetch and initialize questions.
	// Browser only: the quiz is interactive and never rendered server-side, so
	// fetching during SSR only added one Directus request per page render.
	if (browser) fetchQuestions();

	function fetchQuestions() {
		fetch('https://base.klimadashboard.org/items/quiz_questions?fields=*.*')
			.then(async (response) => {
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				const data = await response.json();

				// Reformat questions
				const reformattedQuestions = (data?.data ?? [])
					.filter((d) => d.countries.indexOf(PUBLIC_VERSION) > -1)
					.map((question) => {
						const totalAnswerCount = question.answers.reduce(
							(sum, answer) => sum + (answer.answer_count || 0),
							0
						);

						const reformattedAnswers = question.answers.map((answer) => ({
							...answer,
							percentage:
								totalAnswerCount > 0 ? ((answer.answer_count || 0) / totalAnswerCount) * 100 : 0
						}));

						return {
							...question,
							total_answer_count: totalAnswerCount,
							answers: reformattedAnswers
						};
					});

				quizQuestions = shuffleArray(reformattedQuestions).slice(0, 10); // shuffle array and get first 10 questions
			})
			.catch((error) => {
				console.error('Error fetching questions:', error);
			});
	}

	function shuffleArray(arr) {
		for (let i = arr.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[arr[i], arr[j]] = [arr[j], arr[i]];
		}
		return arr;
	}

	// Derived store: current question for convenience
	$: currentQuestion = quizQuestions[questionIndex];

	// Handle answer click
	async function handleAnswerClick(answerId) {
		// If an answer has already been selected, do nothing
		if (selectedAnswerId !== null) return;

		selectedAnswerId = answerId;

		const selectedAnswer = currentQuestion.answers.find((a) => a.id === answerId);
		if (!selectedAnswer) return;

		// Mark the question as correct/incorrect
		quizQuestions[questionIndex].correct = selectedAnswer.is_true == true;

		// Submit the clicked answer
		submitAnswer(answerId);
	}

	// Go to the next question
	function nextQuestion() {
		if (questionIndex < quizQuestions.length - 1) {
			questionIndex++;
			selectedAnswerId = null; // Reset for the next question
		} else {
			quizCompleted = true;
		}
	}

	// Count the vote (the server increments answer_count itself)
	function submitAnswer(answerId) {
		fetch(`/api/quiz-answers/${encodeURIComponent(answerId)}/vote`, { method: 'POST' })
			.then((response) => {
				if (!response.ok) {
					throw new Error(`Failed to update answer count: ${response.statusText}`);
				}
			})
			.catch((error) => {
				console.error('Error updating answer count:', error);
			});
	}
</script>

{#if page.data.language.code == 'de'}
	<section class="bg-gray-50 dark:bg-gray-900 p-4">
		<div class="container p-4 bg-white dark:bg-gray-700 rounded-2xl">
			<h2 class="t-label pb-1">{page.data.translations.climateQuiz}</h2>
			{#if quizQuestions.length > 0}
				<!-- Progress indicator -->
				<div class="flex gap-1">
					{#each quizQuestions as q}
						<div
							class="h-1 w-full bg-gray-100
							{q.correct === true ? 'bg-green-500' : ''}
							{q.correct === false ? 'bg-red-500' : ''}"
						></div>
					{/each}
				</div>

				{#if !quizCompleted}
					{#if currentQuestion}
						<div class="quiz-container">
							<h3 class="t-headline my-4">{@html currentQuestion.question}</h3>

							{#if currentQuestion.text_question}
								<div class="t-lead mb-4">
									{@html currentQuestion.text_question}
								</div>
							{/if}

							<div class="flex flex-col gap-2">
								{#each currentQuestion.answers as answer}
									<button
										type="button"
										class="relative overflow-hidden rounded-xl p-4 text-left t-body transition duration-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500
										{selectedAnswerId !== null
											? answer.is_true
												? 'bg-green-300 text-gray-900'
												: 'bg-red-300 text-gray-900'
											: 'cursor-pointer bg-gray-100 hover:bg-gray-200 dark:bg-gray-900 dark:hover:bg-gray-800'}
										{selectedAnswerId === answer.id ? 'ring-2 ring-gray-900 dark:ring-white' : ''}"
										on:click={() => handleAnswerClick(answer.id)}
										disabled={selectedAnswerId !== null}
										aria-pressed={selectedAnswerId === null ? undefined : selectedAnswerId === answer.id}
									>
										<!-- Colored bar -->
										<div
											class="absolute bottom-0 left-0 top-0
											{answer.is_true ? 'bg-green-400' : 'bg-red-400'}
											transition-[width]"
											style="width: {selectedAnswerId !== null ? answer.percentage : 0}%"
										></div>
										<div class="relative flex items-baseline justify-between gap-4">
											<span>
												{#if selectedAnswerId !== null}
													<span class="t-label">{answer.is_true ? '✓ Richtig' : '✗ Falsch'}:</span>
												{/if}
												{answer.label}
											</span>
											{#if selectedAnswerId !== null}
												<span class="t-small tabular-nums shrink-0">{Math.round(answer.percentage)} %</span>
											{/if}
										</div>
									</button>
								{/each}
							</div>

							<!-- Feedback / Explanation after click -->
							{#if selectedAnswerId !== null}
								<div class="space-y-4 mt-4 t-body" aria-live="polite">
									<p>
										{#if currentQuestion.correct}
											Korrekt!
										{:else}
											Leider falsch.
										{/if}

										{Math.round(currentQuestion.answers.find((d) => d.is_true).percentage)}% der
										{currentQuestion.total_answer_count} Quiz-Teilnehmer:innen haben die Frage richtig
										beantwortet.
									</p>

									{#if currentQuestion.text_answer}
										<div>
											{@html currentQuestion.text_answer}
										</div>
									{/if}

									<div class="flex">
										<Button variant="primary" class="mx-auto" on:click={nextQuestion}>Weiter</Button>
									</div>
								</div>
							{/if}
						</div>
					{/if}
				{:else}
					<!-- Quiz complete -->
					<div class="t-lead">
						<h3 class="t-section my-4">Gratuliere, du hast alle Fragen beantwortet!</h3>
						<p>
							Von {quizQuestions.length} Fragen hast du
							{quizQuestions.filter((d) => d.correct).length} korrekt beantwortet.
						</p>
					</div>
				{/if}
			{:else}
				<p class="t-small mt-2">Fragen werden geladen …</p>
			{/if}
		</div>
	</section>
{/if}
